"use strict";

// Build 219-A2/A3/A4: the Blueprint library, deployment planning and
// deployment (docs/anxhost/BLUEPRINTS.md).
//
// - Definitions live in <config>/blueprints.json; deployments in
//   <config>/blueprint-deployments.json. They are separate on purpose:
//   deleting a Blueprint never touches a deployment or a server, and
//   deleting a deployment record never touches a server.
// - Deployment is not a new engine. Each service is installed with the
//   Marketplace's existing installTemplate (durable job, dependency check,
//   publisher trust, cancellation at phase boundaries) and its backup
//   schedule is saved with the existing backups route.
// - Secrets typed at deploy time pass straight to installTemplate's
//   write-only user-secret path. Credentials the install generates are kept
//   in memory for one read and are never written to a file.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const os = require("os");
const model = require("../shared/blueprintModel");
const { buildDeploymentPlan, serviceInstanceId } = require("../shared/blueprintPlan");

const STORE_SCHEMA_VERSION = 1;
const MAX_STORED_BLUEPRINTS = 200;
const MAX_STORED_DEPLOYMENTS = 200;
const MAX_LOG_ENTRIES = 80;
const TERMINAL_STATES = new Set(["succeeded", "partial", "failed", "cancelled", "interrupted"]);
const ACTIVE_STATES = new Set(["running", "cancelling"]);
const BUILTIN_PATH = path.join(__dirname, "..", "..", "config", "blueprints-builtin.json");

let configDirOverride = null;
let depsOverride = {};
let storeQueue = Promise.resolve();
const running = new Map(); // deploymentId -> { cancelRequested }
const oneTimeCredentials = new Map(); // deploymentId -> [{ service, credentials }]

function blueprintError(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  error.details = details;
  return error;
}

// Free space on the drive that holds this app's data (where local servers
// are created by default). Unknown rather than guessed when it can't be read.
function localDisk() {
  try {
    const target = process.env.ANXHUB_CONFIG_DIR || os.homedir();
    const stats = fs.statfsSync(target);
    return { free: Number(stats.bavail) * Number(stats.bsize), total: Number(stats.blocks) * Number(stats.bsize) };
  } catch {
    return null;
  }
}

// Real dependencies are loaded lazily so the module can be required (and
// tested) without Electron or the Marketplace's executors.
function deps() {
  const real = {
    now: () => new Date(),
    randomId: () => crypto.randomBytes(6).toString("hex"),
    // Same rule as nodeService and the other stores: ANXHUB_CONFIG_DIR (set by
    // isolated QA profiles) wins over the profile's config folder.
    configDir: () => {
      if (process.env.ANXHUB_CONFIG_DIR) return process.env.ANXHUB_CONFIG_DIR;
      const { app } = require("electron");
      return path.join(app.getPath("userData"), "config");
    },
    listTemplates: () => require("./marketplaceService").listTemplates().templates,
    installTemplate: (payload) => require("./marketplaceService").installTemplate(payload),
    getInstallPlanPreview: (payload) => require("./marketplaceService").getTemplateInstallPlanPreview(payload),
    listInstances: (options) => require("./serviceRouter").listInstances(options),
    getDockerSnapshot: (options) => require("./serviceRouter").getDockerSnapshot(options),
    listDockerContainers: (options) => require("./serviceRouter").listDockerContainers(options),
    saveBackupSchedule: (payload) => require("./serviceRouter").saveBackupSchedule(payload),
    deleteInstance: (instanceId, options) => require("./serviceRouter").deleteInstance(instanceId, options),
    deleteDockerContainer: (name, options) => require("./serviceRouter").deleteDockerContainer(name, options),
    getExecutionTarget: (nodeId) => require("./nodeService").getExecutionTarget(nodeId),
    getNodeName: (nodeId) => {
      try {
        const node = require("./nodeService").getNode(nodeId);
        return node?.name || node?.displayName || null;
      } catch {
        return null;
      }
    },
    getAgentHealth: (config) => require("./agentClient").getHealth(config, { timeoutMs: 8000 }),
    getAgentSystem: (config) => require("./agentClient").getSystemStats(config),
    localFacts: () => ({
      health: { mode: "read-write", identity: { platform: process.platform, architecture: process.arch, hostname: os.hostname(), agentVersion: null } },
      system: { platform: process.platform, cpu: { cores: os.cpus().length }, memory: { total: os.totalmem(), available: os.freemem() }, disk: localDisk() },
    }),
  };
  return { ...real, ...depsOverride };
}

function configureBlueprintService({ configDir = null, overrides = {} } = {}) {
  configDirOverride = configDir;
  depsOverride = overrides || {};
  running.clear();
  oneTimeCredentials.clear();
  storeQueue = Promise.resolve();
}

function configDir() {
  return configDirOverride || deps().configDir();
}

function blueprintsPath() {
  return path.join(configDir(), "blueprints.json");
}

function deploymentsPath() {
  return path.join(configDir(), "blueprint-deployments.json");
}

function readStore(filePath, key) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (parsed && parsed.schemaVersion === STORE_SCHEMA_VERSION && Array.isArray(parsed[key])) return parsed[key];
    // A newer or broken file is never overwritten silently: keep it aside.
    preserveUnreadable(filePath);
    return [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    preserveUnreadable(filePath);
    return [];
  }
}

function preserveUnreadable(filePath) {
  try {
    if (fs.existsSync(filePath)) fs.copyFileSync(filePath, `${filePath}.unreadable-${Date.now()}`);
  } catch {}
}

function writeStore(filePath, key, entries) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify({ schemaVersion: STORE_SCHEMA_VERSION, [key]: entries }, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(temporary, filePath);
}

// All store writes are serialized so two IPC calls can't interleave a
// read-modify-write and lose an update.
function withStore(operation) {
  const next = storeQueue.then(operation, operation);
  storeQueue = next.catch(() => {});
  return next;
}

function catalogMap() {
  return new Map(deps().listTemplates().map((template) => [template.id, template]));
}

function readBuiltins() {
  try {
    const raw = JSON.parse(fs.readFileSync(BUILTIN_PATH, "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function builtinBlueprints(catalog = catalogMap()) {
  return readBuiltins().map((entry) => {
    const result = model.validateBlueprint(entry, { catalog, allowBuiltinSource: true });
    return result.ok ? { ...result.blueprint, builtin: true, readOnly: true } : null;
  }).filter(Boolean);
}

function describe(blueprint, catalog) {
  const requirements = model.summarizeRequirements(blueprint, catalog);
  return {
    ...blueprint,
    requirements: {
      services: requirements.services.map((service) => ({
        key: service.key,
        name: service.name,
        templateId: service.templateId,
        templateName: service.templateName,
        category: service.category,
        runtime: service.runtime,
        ports: service.ports,
        memory: service.memory,
        storageGb: service.storageGb,
        dependsOn: service.dependsOn,
        secrets: service.secrets,
        requiresEula: service.requiresEula,
        backup: service.backup,
        autoStart: service.autoStart,
      })),
      totalMemoryMb: requirements.totalMemoryMb,
      totalStorageGb: requirements.totalStorageGb,
      needsDocker: requirements.needsDocker,
      runtimes: requirements.runtimes,
      platforms: requirements.platforms,
      eulas: requirements.eulas,
      order: model.orderServices(blueprint.services),
    },
  };
}

// --- Library -------------------------------------------------------------

function listBlueprints() {
  const catalog = catalogMap();
  const stored = readStore(blueprintsPath(), "blueprints");
  const user = [];
  const invalid = [];
  for (const entry of stored) {
    const result = model.validateBlueprint(entry, { catalog });
    if (result.ok) user.push(describe(result.blueprint, catalog));
    // A saved Blueprint that no longer validates (its template left the
    // catalog) is listed as unavailable, never dropped or rewritten.
    else invalid.push({ id: entry?.id || null, name: typeof entry?.name === "string" ? entry.name.slice(0, 80) : "Unnamed Blueprint", unavailable: true, errors: result.errors.slice(0, 5) });
  }
  return {
    format: model.BLUEPRINT_FORMAT,
    formatVersion: model.BLUEPRINT_FORMAT_VERSION,
    builtin: builtinBlueprints(catalog).map((blueprint) => describe(blueprint, catalog)),
    blueprints: user,
    unavailable: invalid,
    compatibleTemplates: [...catalog.values()]
      .map((template) => ({ template, compatibility: model.templateBlueprintCompatibility(template) }))
      .filter((entry) => entry.compatibility.compatible)
      .map(({ template }) => ({
        id: template.id,
        displayName: template.displayName,
        category: template.category,
        runtime: model.templateRuntime(template),
        defaultPorts: Array.isArray(template.defaultPorts) ? template.defaultPorts.filter(Number.isInteger) : [],
        defaultRam: template.defaultRam || null,
        platforms: model.templatePlatforms(template),
        userSecrets: (template.userSecrets || []).map((secret) => ({ setting: secret.setting, label: secret.label, required: secret.required === true })),
        minecraft: template.category === "Minecraft",
      })),
  };
}

function findBlueprint(id, catalog = catalogMap()) {
  const builtin = builtinBlueprints(catalog).find((entry) => entry.id === id);
  if (builtin) return builtin;
  const stored = readStore(blueprintsPath(), "blueprints").find((entry) => entry?.id === id);
  if (!stored) throw blueprintError("BLUEPRINT_NOT_FOUND", "That Blueprint doesn't exist any more.");
  const result = model.validateBlueprint(stored, { catalog });
  if (!result.ok) throw blueprintError("BLUEPRINT_UNAVAILABLE", result.errors[0]?.message || "This Blueprint can't be used.", { errors: result.errors.slice(0, 10) });
  return result.blueprint;
}

function getBlueprint(id) {
  const catalog = catalogMap();
  return describe(findBlueprint(String(id || ""), catalog), catalog);
}

function uniqueId(base, taken) {
  let candidate = model.slugifyBlueprintId(base);
  if (candidate.startsWith("builtin-")) candidate = `my-${candidate.slice("builtin-".length)}`;
  let suffix = 2;
  const root = candidate.slice(0, 56);
  while (taken.has(candidate)) candidate = `${root}-${suffix++}`;
  return candidate;
}

function assertValid(document, catalog) {
  const result = model.validateBlueprint(document, { catalog });
  if (!result.ok) {
    throw blueprintError("BLUEPRINT_INVALID", result.errors[0]?.message || "This Blueprint isn't valid.", { errors: result.errors.slice(0, 20) });
  }
  return result.blueprint;
}

function saveBlueprint(input = {}, { sourceKind = "user" } = {}) {
  return withStore(() => {
    const catalog = catalogMap();
    const stored = readStore(blueprintsPath(), "blueprints");
    const now = deps().now().toISOString();
    const existingIndex = input.id ? stored.findIndex((entry) => entry?.id === input.id) : -1;
    if (input.id && String(input.id).startsWith("builtin-")) {
      throw blueprintError("BLUEPRINT_READ_ONLY", "Built-in Blueprints can't be changed. Duplicate it to make your own.");
    }
    if (existingIndex < 0 && stored.length >= MAX_STORED_BLUEPRINTS) {
      throw blueprintError("BLUEPRINT_LIMIT", `You can keep up to ${MAX_STORED_BLUEPRINTS} Blueprints.`);
    }
    const taken = new Set([...stored.map((entry) => entry?.id), ...readBuiltins().map((entry) => entry.id)]);
    const previous = existingIndex >= 0 ? stored[existingIndex] : null;
    const document = {
      ...input,
      format: model.BLUEPRINT_FORMAT,
      formatVersion: model.BLUEPRINT_FORMAT_VERSION,
      id: previous ? previous.id : uniqueId(input.name || "blueprint", taken),
      createdAt: previous?.createdAt || now,
      updatedAt: now,
      source: previous?.source || input.source || { kind: sourceKind },
    };
    if (document.source?.kind === "builtin") document.source = { kind: "user" };
    const blueprint = assertValid(document, catalog);
    if (existingIndex >= 0) stored[existingIndex] = blueprint;
    else stored.push(blueprint);
    writeStore(blueprintsPath(), "blueprints", stored);
    return describe(blueprint, catalog);
  });
}

async function duplicateBlueprint(id, name = null) {
  const catalog = catalogMap();
  const original = findBlueprint(String(id || ""), catalog);
  const { id: _id, createdAt: _created, updatedAt: _updated, builtin: _builtin, readOnly: _readOnly, ...rest } = original;
  return saveBlueprint({ ...rest, name: String(name || `${original.name} (copy)`).slice(0, model.LIMITS.maxNameLength), source: { kind: "user" } });
}

async function renameBlueprint(id, name) {
  const catalog = catalogMap();
  const blueprint = findBlueprint(String(id || ""), catalog);
  if (blueprint.builtin) throw blueprintError("BLUEPRINT_READ_ONLY", "Built-in Blueprints can't be renamed. Duplicate it to make your own.");
  return saveBlueprint({ ...blueprint, name });
}

function deleteBlueprint(id) {
  return withStore(() => {
    if (String(id || "").startsWith("builtin-")) throw blueprintError("BLUEPRINT_READ_ONLY", "Built-in Blueprints can't be deleted.");
    const stored = readStore(blueprintsPath(), "blueprints");
    const next = stored.filter((entry) => entry?.id !== id);
    if (next.length === stored.length) throw blueprintError("BLUEPRINT_NOT_FOUND", "That Blueprint doesn't exist any more.");
    writeStore(blueprintsPath(), "blueprints", next);
    // Deployments keep their own snapshot of the Blueprint; servers are
    // untouched. Nothing else is deleted.
    return { deleted: id, deploymentsKept: readStore(deploymentsPath(), "deployments").filter((entry) => entry.blueprintId === id).length };
  });
}

// Import: the main process reads and validates; the renderer only gets the
// result. The document's own id, dates and source are replaced.
async function importBlueprintText(text) {
  const catalog = catalogMap();
  const result = model.validateBlueprint(String(text || ""), { catalog });
  if (!result.ok) {
    throw blueprintError("BLUEPRINT_IMPORT_INVALID", result.errors[0]?.message || "This file isn't a valid Blueprint.", { errors: result.errors.slice(0, 20) });
  }
  const { id: _id, createdAt: _created, updatedAt: _updated, ...rest } = result.blueprint;
  return saveBlueprint({ ...rest, source: { kind: "imported" } }, { sourceKind: "imported" });
}

function exportBlueprintText(id) {
  const blueprint = findBlueprint(String(id || ""));
  return {
    fileName: `${model.slugifyBlueprintId(blueprint.name)}.anxblueprint.json`,
    text: `${JSON.stringify(model.exportBlueprint(blueprint), null, 2)}\n`,
  };
}

// Save existing servers on one computer as a new Blueprint. Only what the
// model allows is copied: template, ports, memory, Minecraft version and
// secret references for secrets the template declares. Paths, files,
// environment, credentials and identities stay where they are.
async function createBlueprintFromServers({ nodeId = null, instanceIds = [], name = "" } = {}) {
  if (!Array.isArray(instanceIds) || instanceIds.length === 0 || instanceIds.length > model.LIMITS.maxServices) {
    throw blueprintError("BLUEPRINT_INVALID", `Choose 1 to ${model.LIMITS.maxServices} servers.`);
  }
  const catalog = catalogMap();
  const listed = await deps().listInstances({ nodeId });
  const instances = Array.isArray(listed) ? listed : Array.isArray(listed?.instances) ? listed.instances : [];
  const services = [];
  for (const instanceId of instanceIds) {
    const instance = instances.find((entry) => entry?.id === instanceId);
    if (!instance) throw blueprintError("BLUEPRINT_SERVER_NOT_FOUND", `${instanceId} isn't on that computer any more.`);
    const service = model.serviceFromInstance(instance, catalog);
    let key = service.key;
    let suffix = 2;
    while (services.some((entry) => entry.key === key)) key = `${service.key.slice(0, 28)}-${suffix++}`;
    // This dialog has no name fields, so two servers with one display name are
    // told apart here.
    services.push({ ...service, key, name: model.uniqueServiceName(service.name, services) });
  }
  const label = String(name || "").trim() || (services.length === 1 ? `${services[0].name} Blueprint` : "Saved environment");
  return saveBlueprint({
    name: label.slice(0, model.LIMITS.maxNameLength),
    description: `Saved from ${services.length} server${services.length === 1 ? "" : "s"}. Data, files and secrets are not included.`,
    services,
    source: { kind: "saved-environment", ...(services.length === 1 ? { fromServer: services[0].name } : {}) },
  }, { sourceKind: "saved-environment" });
}

// --- Planning ------------------------------------------------------------

function extractList(result, key) {
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.[key])) return result[key];
  return [];
}

// The server list, or an error. A reply without a list is a failed read, not
// an empty computer.
async function readInstances(nodeId) {
  const result = await deps().listInstances({ nodeId });
  if (!Array.isArray(result) && !Array.isArray(result?.instances)) throw blueprintError("WORKLOADS_UNREADABLE", "The server list couldn't be read.");
  return extractList(result, "instances");
}

// What runs on a computer right now, for decisions that install or delete.
// Throws when a list this decision needs can't be read: "couldn't check" must
// never be taken as "nothing there". Docker that isn't running lists no
// containers, although they exist.
async function readWorkloads(nodeId, { docker = false, instances = true } = {}) {
  const workloads = { instances: [], containers: [] };
  if (instances) {
    workloads.instances = await readInstances(nodeId).catch(() => {
      throw blueprintError("WORKLOADS_UNREADABLE", "AnxHost couldn't read the servers on this computer, so it changed nothing. Check that the computer responds, then try again.");
    });
  }
  const snapshot = await deps().getDockerSnapshot({ nodeId }).catch(() => null);
  if (docker && !dockerAvailability(snapshot).available) {
    throw blueprintError("WORKLOADS_UNREADABLE", "AnxHost couldn't read the Docker containers on this computer, so it changed nothing. Check that Docker is running, then try again.");
  }
  workloads.containers = extractList(snapshot, "containers");
  return workloads;
}

function findWorkload(workloads, instanceId) {
  return workloads.instances.find((entry) => entry?.id === instanceId)
    || workloads.containers.find((entry) => entry?.name === instanceId)
    || null;
}

function isWorkloadRunning(entry) {
  return /^(running|starting|stopping|restarting|paused)$/i.test(String(entry?.state || "")) || /^up\b/i.test(String(entry?.status || ""));
}

function dockerAvailability(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return { available: false, reason: "Docker status couldn't be read." };
  const capability = snapshot.capabilities || snapshot.capability || snapshot.status || {};
  const running = capability.running ?? capability.daemonRunning ?? snapshot.daemonRunning ?? snapshot.running ?? snapshot.available;
  if (running === true) return { available: true, reason: null };
  return { available: false, reason: capability.repairGuidance || snapshot.message || snapshot.reason || "Docker isn't installed or isn't running." };
}

async function collectFacts(blueprint, nodeId) {
  const d = deps();
  const facts = { reachable: false, dependencies: {} };
  let target;
  try {
    target = d.getExecutionTarget(nodeId);
  } catch (error) {
    facts.error = error?.code === "NODE_NOT_FOUND" ? "That computer isn't connected to AnxHost any more." : (error?.message || "That computer can't be used.");
    return facts;
  }
  try {
    if (target.type === "agent") {
      facts.health = await d.getAgentHealth(target.config);
      facts.system = await d.getAgentSystem(target.config).catch(() => null);
      facts.instanceRoot = facts.system?.instanceRoot || null;
    } else {
      Object.assign(facts, d.localFacts());
    }
    facts.reachable = true;
  } catch (error) {
    facts.error = error?.code === "AGENT_AUTH_FAILED"
      ? "The Agent refused AnxHost's key. Open Computers to repair the connection."
      : "AnxHost couldn't reach this computer's Agent.";
    return facts;
  }
  const requests = [
    readInstances(nodeId).then((instances) => { facts.instances = instances; }).catch(() => { facts.instances = []; facts.instancesUnavailable = true; }),
  ];
  // Docker is read even when no service needs it: containers' published
  // ports count as ports in use.
  requests.push(d.getDockerSnapshot({ nodeId }).then((snapshot) => {
    facts.docker = dockerAvailability(snapshot);
    facts.containers = extractList(snapshot, "containers");
  }).catch((error) => {
    facts.docker = { available: false, reason: error?.code === "DOCKER_DISABLED" ? "Docker is turned off for this computer in AnxHost." : "Docker status couldn't be read." };
    facts.containers = [];
    facts.containersUnavailable = true;
  }));
  for (const templateId of [...new Set(blueprint.services.map((service) => service.templateId))]) {
    requests.push(d.getInstallPlanPreview({ templateId, nodeId }).then((preview) => {
      const dependencies = preview?.dependencies || {};
      const missing = Array.isArray(dependencies.missing)
        ? dependencies.missing.map((entry) => entry?.name || entry?.id || String(entry))
        : Array.isArray(dependencies.dependencies)
          ? dependencies.dependencies.filter((entry) => entry && entry.installed === false && entry.required !== false).map((entry) => entry.name || entry.id)
          : [];
      facts.dependencies[templateId] = { checked: dependencies.checked !== false, ok: dependencies.ok !== false && missing.length === 0, missing, message: dependencies.message || null };
      if (!facts.system?.disk && preview?.disk?.ok !== null && Number.isFinite(preview?.disk?.freeBytes)) {
        facts.system = { ...(facts.system || {}), disk: { free: preview.disk.freeBytes } };
      }
    }).catch((error) => { facts.dependencies[templateId] = { checked: false, ok: null, message: error?.message || null }; }));
  }
  await Promise.all(requests);
  return facts;
}

function readDeployments() {
  return readStore(deploymentsPath(), "deployments");
}

function activeDeployments() {
  return readDeployments().filter((entry) => ACTIVE_STATES.has(entry.state));
}

async function planDeployment({ blueprintId, nodeId = null, deploymentId = null } = {}) {
  const catalog = catalogMap();
  const blueprint = deploymentId ? deploymentBlueprint(deploymentId, catalog) : findBlueprint(String(blueprintId || ""), catalog);
  const deployment = deploymentId ? findDeployment(deploymentId) : null;
  const targetNodeId = deployment ? deployment.nodeId : nodeId;
  const facts = await collectFacts(blueprint, targetNodeId);
  const plan = buildDeploymentPlan({
    blueprint,
    catalog,
    facts,
    node: { id: targetNodeId, name: deps().getNodeName(targetNodeId), local: !targetNodeId || targetNodeId === "application-host" },
    deployment,
    activeDeployments: activeDeployments(),
  });
  return plan;
}

// --- Deployments ---------------------------------------------------------

function findDeployment(id) {
  const deployment = readDeployments().find((entry) => entry.id === id);
  if (!deployment) throw blueprintError("DEPLOYMENT_NOT_FOUND", "That deployment record doesn't exist any more.");
  return deployment;
}

function deploymentBlueprint(id, catalog = catalogMap()) {
  const deployment = findDeployment(id);
  const result = model.validateBlueprint(deployment.blueprint, { catalog, allowBuiltinSource: true });
  if (!result.ok) throw blueprintError("BLUEPRINT_UNAVAILABLE", result.errors[0]?.message || "This deployment's Blueprint can't be used any more.");
  return result.blueprint;
}

function publicDeployment(entry) {
  if (!entry) return null;
  return {
    ...entry,
    running: running.has(entry.id),
    hasCredentials: oneTimeCredentials.has(entry.id),
  };
}

function listDeployments() {
  return { deployments: readDeployments().map(publicDeployment).sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt))) };
}

function getDeployment(id) {
  return publicDeployment(findDeployment(String(id || "")));
}

function updateDeployment(id, mutate) {
  return withStore(() => {
    const deployments = readDeployments();
    const index = deployments.findIndex((entry) => entry.id === id);
    if (index < 0) throw blueprintError("DEPLOYMENT_NOT_FOUND", "That deployment record doesn't exist any more.");
    const next = mutate(structuredClone(deployments[index])) || deployments[index];
    next.updatedAt = deps().now().toISOString();
    if (Array.isArray(next.log) && next.log.length > MAX_LOG_ENTRIES) next.log = next.log.slice(-MAX_LOG_ENTRIES);
    deployments[index] = next;
    writeStore(deploymentsPath(), "deployments", deployments);
    return next;
  });
}

function logLine(deployment, message) {
  deployment.log = Array.isArray(deployment.log) ? deployment.log : [];
  deployment.log.push({ at: deps().now().toISOString(), message: String(message).slice(0, 300) });
}

function safeError(error) {
  const code = String(error?.code || error?.payload?.error?.code || "INSTALL_FAILED").slice(0, 64);
  const message = String(error?.payload?.error?.message || error?.message || "The install failed.")
    .replace(/(token|secret|password|key)=\S+/gi, "$1=[redacted]")
    .slice(0, 400);
  return { code, message };
}

function validateApprovals(plan, approvals = {}, secrets = {}) {
  if (approvals.acknowledged !== true) {
    throw blueprintError("DEPLOYMENT_APPROVAL_REQUIRED", "Review the plan and approve it before deploying.");
  }
  if (plan.eulas.length && approvals.eula !== true) {
    throw blueprintError("EULA_REQUIRED", "Accept the Minecraft EULA to deploy this Blueprint.");
  }
  if (plan.needsDependencyApproval && approvals.dependencies !== true) {
    throw blueprintError("DEPENDENCY_APPROVAL_REQUIRED", "Approve installing the missing programs, or install them yourself first.");
  }
  for (const secret of plan.secrets) {
    const value = secrets?.[secret.service]?.[secret.setting];
    if (secret.required && (typeof value !== "string" || !value.trim())) {
      throw blueprintError("SECRET_REQUIRED", `Enter ${secret.label} to deploy.`, { service: secret.service, setting: secret.setting });
    }
  }
}

function createDeploymentRecord({ blueprint, plan, nodeId }) {
  const now = deps().now().toISOString();
  return {
    id: `dep-${deps().randomId()}`,
    blueprintId: blueprint.id,
    blueprintName: blueprint.name,
    blueprintVersion: blueprint.version,
    // A snapshot of the definition as deployed (no secret values exist in
    // it). Editing or deleting the Blueprint later doesn't change this.
    blueprint: { ...blueprint, builtin: undefined, readOnly: undefined },
    nodeId: nodeId || null,
    nodeName: plan.computer.name,
    computer: plan.computer,
    state: "running",
    createdAt: now,
    updatedAt: now,
    startedAt: now,
    finishedAt: null,
    attempts: 1,
    services: plan.steps.map((step) => ({
      key: step.key,
      name: step.name,
      templateId: step.templateId,
      templateName: step.templateName,
      runtime: step.runtime,
      instanceId: step.instanceId,
      ports: step.ports,
      dependsOn: step.dependsOn,
      state: "pending",
      createdByDeployment: false,
      backup: step.backup ? { state: "pending", intervalHours: step.backup.intervalHours, type: step.backup.type } : null,
      error: null,
      startedAt: null,
      finishedAt: null,
    })),
    log: [],
  };
}

async function deployBlueprint({ blueprintId, nodeId = null, approvals = {}, secrets = {} } = {}) {
  const catalog = catalogMap();
  const blueprint = findBlueprint(String(blueprintId || ""), catalog);
  const plan = await planDeployment({ blueprintId: blueprint.id, nodeId });
  // The main process enforces the plan; the Review screen only shows it.
  if (!plan.canDeploy) {
    const first = plan.findings.find((entry) => entry.severity === "block");
    throw blueprintError("DEPLOYMENT_BLOCKED", first ? `${first.title}. ${first.detail}` : "This deployment can't run.", { findings: plan.findings.filter((entry) => entry.severity === "block").map((entry) => entry.code) });
  }
  validateApprovals(plan, approvals, secrets);
  const record = await withStore(() => {
    const deployments = readDeployments();
    // Duplicate prevention: one active deployment per Blueprint and computer.
    if (deployments.some((entry) => ACTIVE_STATES.has(entry.state) && entry.blueprintId === blueprint.id && entry.nodeId === (nodeId || null))) {
      throw blueprintError("DEPLOYMENT_IN_PROGRESS", "This Blueprint is already being deployed to that computer.");
    }
    const created = createDeploymentRecord({ blueprint, plan, nodeId });
    logLine(created, `Deployment approved for ${plan.computer.name}.`);
    deployments.push(created);
    while (deployments.length > MAX_STORED_DEPLOYMENTS) {
      const oldest = deployments.findIndex((entry) => TERMINAL_STATES.has(entry.state));
      if (oldest < 0) break;
      deployments.splice(oldest, 1);
    }
    writeStore(deploymentsPath(), "deployments", deployments);
    return created;
  });
  startRun(record.id, { approvals, secrets });
  return publicDeployment(record);
}

async function retryDeployment({ deploymentId, approvals = {}, secrets = {} } = {}) {
  const deployment = findDeployment(String(deploymentId || ""));
  if (ACTIVE_STATES.has(deployment.state) || running.has(deployment.id)) {
    throw blueprintError("DEPLOYMENT_IN_PROGRESS", "This deployment is still running.");
  }
  if (deployment.state === "succeeded") throw blueprintError("DEPLOYMENT_COMPLETE", "Everything in this deployment is already installed.");
  const plan = await planDeployment({ deploymentId: deployment.id });
  if (!plan.canDeploy) {
    const first = plan.findings.find((entry) => entry.severity === "block");
    throw blueprintError("DEPLOYMENT_BLOCKED", first ? `${first.title}. ${first.detail}` : "This deployment can't run.");
  }
  validateApprovals(plan, approvals, secrets);
  const updated = await updateDeployment(deployment.id, (entry) => {
    // Checked again inside the store's queue: two retries can pass the check
    // above while both plans are being made.
    if (ACTIVE_STATES.has(entry.state) || running.has(entry.id)) throw blueprintError("DEPLOYMENT_IN_PROGRESS", "This deployment is still running.");
    entry.state = "running";
    entry.attempts = (entry.attempts || 1) + 1;
    entry.finishedAt = null;
    for (const service of entry.services) {
      if (service.state !== "done") {
        service.state = "pending";
        service.error = null;
      } else if (service.backup && service.backup.state !== "done") {
        service.backup = { ...service.backup, state: "pending", error: undefined };
      }
    }
    logLine(entry, `Retry ${entry.attempts} approved.`);
    return entry;
  });
  startRun(updated.id, { approvals, secrets });
  return publicDeployment(updated);
}

function cancelDeployment(deploymentId) {
  const id = String(deploymentId || "");
  const handle = running.get(id);
  if (!handle) throw blueprintError("DEPLOYMENT_NOT_RUNNING", "This deployment isn't running.");
  handle.cancelRequested = true;
  return updateDeployment(id, (entry) => {
    if (entry.state === "running") entry.state = "cancelling";
    logLine(entry, "Cancel requested. The service being installed finishes first; nothing after it starts.");
    return entry;
  }).then(publicDeployment);
}

function startRun(id, context) {
  const handle = { cancelRequested: false, done: null };
  running.set(id, handle);
  handle.done = runDeployment(id, context, handle)
    .catch(async (error) => {
      await updateDeployment(id, (entry) => {
        entry.state = "failed";
        entry.finishedAt = deps().now().toISOString();
        logLine(entry, `Deployment stopped: ${safeError(error).message}`);
        return entry;
      }).catch(() => {});
    })
    .finally(() => {
      running.delete(id);
    });
  return handle.done;
}

// A server is this deployment's own only if the deployment created it, or
// started creating it when no server of that name existed.
function ownsInstance(service) {
  return Boolean(service?.createdByDeployment || (service?.installAttempted && service.existedBefore === false));
}

// Saves a service's backup schedule and records the outcome. A failure keeps
// the server and leaves the schedule for Retry.
async function saveServiceBackups(id, nodeId, service, instanceId) {
  try {
    await deps().saveBackupSchedule({
      nodeId: nodeId || undefined,
      instanceId,
      enabled: true,
      type: service.backup.type || "full",
      intervalHours: service.backup.intervalHours,
      ...(service.backup.keepLast ? { keepLast: service.backup.keepLast } : {}),
      ...(service.backup.maxAgeDays ? { maxAgeDays: service.backup.maxAgeDays } : {}),
    });
    await updateDeployment(id, (entry) => {
      const target = entry.services.find((item) => item.key === service.key);
      target.backup = { ...(target.backup || {}), state: "done", error: undefined };
      logLine(entry, `Backups set for ${target.name}: every ${service.backup.intervalHours} h.`);
      return entry;
    });
  } catch (error) {
    await updateDeployment(id, (entry) => {
      const target = entry.services.find((item) => item.key === service.key);
      target.backup = { ...(target.backup || {}), state: "failed", error: safeError(error) };
      logLine(entry, `${target.name} is installed, but its backup schedule wasn't saved: ${safeError(error).message}`);
      return entry;
    });
  }
}

async function runDeployment(id, { approvals = {}, secrets = {} }, handle) {
  const d = deps();
  const catalog = catalogMap();
  const initial = findDeployment(id);
  const blueprint = deploymentBlueprint(id, catalog);
  const order = model.orderServices(blueprint.services);
  for (const key of order) {
    const current = findDeployment(id);
    const record = current.services.find((entry) => entry.key === key);
    if (!record) continue;
    if (handle.cancelRequested) break;
    const service = blueprint.services.find((entry) => entry.key === key);
    const wantsBackups = Boolean(service.backup && service.backup.enabled !== false);
    if (record.state === "done") {
      // Installed by an earlier attempt: only a schedule that wasn't saved is
      // left to do.
      if (wantsBackups && record.backup?.state === "pending") await saveServiceBackups(id, initial.nodeId, service, record.instanceId);
      continue;
    }
    const blockedBy = (service.dependsOn || []).find((dependency) => current.services.find((entry) => entry.key === dependency)?.state !== "done");
    if (blockedBy) {
      const blockedByName = current.services.find((entry) => entry.key === blockedBy)?.name || blockedBy;
      await updateDeployment(id, (entry) => {
        const target = entry.services.find((item) => item.key === key);
        target.state = "skipped";
        target.error = { code: "DEPENDENCY_NOT_READY", message: `Skipped because ${blockedByName} didn't install.` };
        logLine(entry, `${target.name} skipped: ${blockedByName} didn't install.`);
        return entry;
      });
      continue;
    }
    const instanceId = record.instanceId || serviceInstanceId(service);
    // Race protection: a server with this name may have appeared since the
    // plan. Unless this deployment created it, it is never touched. If that
    // can't be checked, nothing is installed: the installer would reuse an
    // existing server of the same template.
    let exists;
    try {
      exists = Boolean(findWorkload(await readWorkloads(initial.nodeId, { docker: record.runtime === "docker" }), instanceId));
    } catch (error) {
      await updateDeployment(id, (entry) => {
        const target = entry.services.find((item) => item.key === key);
        target.state = "failed";
        target.error = safeError(error);
        logLine(entry, `${target.name} not installed: ${target.error.message}`);
        return entry;
      });
      continue;
    }
    if (exists && !ownsInstance(record)) {
      await updateDeployment(id, (entry) => {
        const target = entry.services.find((item) => item.key === key);
        target.state = "failed";
        target.error = { code: "NAME_TAKEN", message: `A server named "${instanceId}" already exists, so it wasn't replaced.` };
        logLine(entry, `${target.name} not installed: the name is taken.`);
        return entry;
      });
      continue;
    }
    let installRun = 1;
    await updateDeployment(id, (entry) => {
      const target = entry.services.find((item) => item.key === key);
      target.state = "installing";
      target.startedAt = d.now().toISOString();
      target.error = null;
      // Saved before the install starts, so after a crash a retry still
      // knows the server under this name was started by this deployment.
      if (!target.installAttempted) target.existedBefore = exists;
      target.installAttempted = true;
      // The job store replays a finished install for the same key. That is
      // right while its server exists (the app stopped before this record was
      // saved) and wrong once it is gone: nothing would be installed.
      if (!exists) target.installRun = (target.installRun || 0) + 1;
      installRun = target.installRun || 1;
      logLine(entry, `Installing ${target.name} (${target.templateName}).`);
      return entry;
    });
    try {
      const needsEula = Boolean(model.summarizeRequirements({ services: [service] }, catalog).services[0]?.requiresEula);
      const options = {
        id: instanceId,
        name: service.name,
        ...(Array.isArray(service.ports) && service.ports.length ? { port: service.ports[0], ports: service.ports } : {}),
        ...(service.memory ? { memory: service.memory } : {}),
        ...(service.minecraftVersion ? { version: service.minecraftVersion } : {}),
        // Only the user's tick at deploy time accepts a EULA.
        ...(needsEula ? { acceptEula: approvals.eula === true } : {}),
        start: service.autoStart === true,
        autoInstallDependencies: approvals.dependencies === true,
      };
      const typed = secrets?.[key] && typeof secrets[key] === "object" ? secrets[key] : null;
      if (typed && Object.keys(typed).length) options.userSecrets = { ...typed };
      for (const field of Object.keys(options)) if (options[field] === undefined) delete options[field];
      const result = await d.installTemplate({
        templateId: service.templateId,
        nodeId: initial.nodeId || undefined,
        // A replay of a finished install (app restarted after the install
        // but before this record saved) returns the earlier result instead
        // of installing twice.
        idempotencyKey: `blueprint:${id.slice(0, 24)}:${key}:${installRun}`,
        options,
      });
      const installedId = result?.instance?.id || result?.container?.name || instanceId;
      if (Array.isArray(result?.credentials) && result.credentials.length) {
        const list = oneTimeCredentials.get(id) || [];
        list.push({ service: service.name, credentials: result.credentials.map((entry) => ({ label: entry.label || entry.id, username: entry.username || null, secret: entry.secret })) });
        oneTimeCredentials.set(id, list);
      }
      await updateDeployment(id, (entry) => {
        const target = entry.services.find((item) => item.key === key);
        target.state = "installed";
        target.instanceId = installedId;
        target.createdByDeployment = target.createdByDeployment || target.existedBefore === false;
        logLine(entry, `${target.name} installed as ${installedId}.`);
        return entry;
      });
      if (wantsBackups) await saveServiceBackups(id, initial.nodeId, service, installedId);
      await updateDeployment(id, (entry) => {
        const target = entry.services.find((item) => item.key === key);
        target.state = "done";
        target.finishedAt = d.now().toISOString();
        return entry;
      });
    } catch (error) {
      const failure = safeError(error);
      // A native install that fails keeps its server folder on purpose (the
      // Marketplace reuses it on retry). Whether it was left behind is
      // checked, so clean-up knows what this deployment created. null means it
      // couldn't be checked; the deployment then keeps its claim on the name.
      const leftBehind = await readWorkloads(initial.nodeId, { docker: record.runtime === "docker" })
        .then((workloads) => Boolean(findWorkload(workloads, instanceId)), () => null);
      await updateDeployment(id, (entry) => {
        const target = entry.services.find((item) => item.key === key);
        target.state = failure.code === "INSTALL_CANCELLED" ? "cancelled" : "failed";
        target.error = failure;
        target.finishedAt = d.now().toISOString();
        if (leftBehind && !exists) target.createdByDeployment = true;
        if (leftBehind === false) {
          // Nothing is there, so nothing is owned: a server made by hand under
          // this name later is the user's, not this deployment's.
          target.createdByDeployment = false;
          target.installAttempted = false;
        }
        logLine(entry, `${target.name} failed: ${failure.message}`);
        return entry;
      });
    }
  }
  return updateDeployment(id, (entry) => {
    if (handle.cancelRequested) {
      for (const service of entry.services) if (service.state === "pending") service.state = "cancelled";
    }
    const states = entry.services.map((service) => service.state);
    const backupMissing = entry.services.some((service) => service.state === "done" && service.backup && service.backup.state !== "done");
    const allDone = states.every((state) => state === "done");
    const anyDone = states.some((state) => state === "done");
    entry.state = allDone && !backupMissing
      ? "succeeded"
      : handle.cancelRequested
        ? "cancelled"
        : anyDone
          ? "partial"
          : "failed";
    entry.finishedAt = deps().now().toISOString();
    logLine(entry, entry.state === "succeeded" ? "Deployment finished." : entry.state === "partial" ? "Deployment finished with problems. Retry repairs what didn't finish." : entry.state === "cancelled" ? "Deployment cancelled." : "Deployment failed. Nothing it installed was removed.");
    return entry;
  });
}

// On start-up: a deployment that was running when the app stopped is
// marked interrupted, honestly. Nothing is resumed without the user.
function recoverDeployments() {
  return withStore(() => {
    const deployments = readDeployments();
    let changed = 0;
    for (const entry of deployments) {
      if (!ACTIVE_STATES.has(entry.state) || running.has(entry.id)) continue;
      entry.state = "interrupted";
      entry.finishedAt = deps().now().toISOString();
      for (const service of entry.services || []) {
        if (service.state === "installing" || service.state === "installed") {
          service.state = "interrupted";
          service.error = { code: "INTERRUPTED", message: "AnxHost stopped while this service was installing. Retry checks it and finishes the install." };
        }
      }
      entry.log = Array.isArray(entry.log) ? entry.log : [];
      entry.log.push({ at: deps().now().toISOString(), message: "AnxHost stopped during this deployment. Retry continues from the first unfinished service." });
      changed += 1;
    }
    if (changed) writeStore(deploymentsPath(), "deployments", deployments);
    return { recovered: changed };
  });
}

// Credentials an install generated (database passwords...) are returned once
// and then forgotten. They were never written to disk.
function takeDeploymentCredentials(deploymentId) {
  const id = String(deploymentId || "");
  const list = oneTimeCredentials.get(id) || [];
  oneTimeCredentials.delete(id);
  return { credentials: list };
}

// Removes the deployment record. With removeCreated, also removes servers and
// containers this deployment itself created (never anything that existed
// before it). Docker volumes are kept. Running servers are not removed.
async function removeDeployment({ deploymentId, removeCreated = false } = {}) {
  const deployment = findDeployment(String(deploymentId || ""));
  if (ACTIVE_STATES.has(deployment.state) || running.has(deployment.id)) {
    throw blueprintError("DEPLOYMENT_IN_PROGRESS", "Cancel the deployment and wait for it to stop first.");
  }
  const removed = [];
  const kept = [];
  if (removeCreated) {
    const d = deps();
    for (const service of deployment.services) {
      if (!ownsInstance(service) || !service.instanceId) continue;
      try {
        // Only remove what is actually there under the recorded name. When
        // that can't be checked, the record stays.
        const docker = service.runtime === "docker";
        const workloads = await readWorkloads(deployment.nodeId, { docker, instances: !docker });
        const found = findWorkload({ instances: workloads.instances, containers: docker ? workloads.containers : [] }, service.instanceId);
        if (!found) continue;
        // Checked here because removing a container is "docker rm -f".
        if (isWorkloadRunning(found)) throw blueprintError("WORKLOAD_RUNNING", "It's running. Stop it first, then remove it.");
        if (service.runtime === "docker") await d.deleteDockerContainer(service.instanceId, { nodeId: deployment.nodeId || undefined });
        else await d.deleteInstance(service.instanceId, { nodeId: deployment.nodeId || undefined });
        removed.push(service.instanceId);
      } catch (error) {
        kept.push({ instanceId: service.instanceId, reason: safeError(error).message });
      }
    }
    if (kept.length) {
      await updateDeployment(deployment.id, (entry) => {
        logLine(entry, `Clean-up removed ${removed.length} and kept ${kept.length}: ${kept.map((item) => `${item.instanceId} (${item.reason})`).join("; ")}`);
        for (const service of entry.services) {
          if (removed.includes(service.instanceId)) {
            service.createdByDeployment = false;
            service.installAttempted = false;
            service.state = service.state === "done" ? "removed" : service.state;
          }
        }
        return entry;
      });
      return { removedRecord: false, removed, kept };
    }
  }
  await withStore(() => {
    writeStore(deploymentsPath(), "deployments", readDeployments().filter((entry) => entry.id !== deployment.id));
  });
  oneTimeCredentials.delete(deployment.id);
  return { removedRecord: true, removed, kept };
}

module.exports = {
  configureBlueprintService,
  listBlueprints,
  getBlueprint,
  saveBlueprint,
  duplicateBlueprint,
  renameBlueprint,
  deleteBlueprint,
  importBlueprintText,
  exportBlueprintText,
  createBlueprintFromServers,
  planDeployment,
  deployBlueprint,
  retryDeployment,
  cancelDeployment,
  listDeployments,
  getDeployment,
  recoverDeployments,
  removeDeployment,
  takeDeploymentCredentials,
  _test: {
    collectFacts,
    dockerAvailability,
    waitForRun: (id) => running.get(id)?.done || Promise.resolve(),
    paths: () => ({ blueprints: blueprintsPath(), deployments: deploymentsPath() }),
  },
};
