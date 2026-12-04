"use strict";

// Build 219-A3: deployment planning for Blueprints (docs/anxhost/BLUEPRINTS.md).
//
// Pure: takes a validated Blueprint, the catalog and the facts the main
// process read from the chosen computer, and returns the plan the Review
// step shows. It decides nothing on its own beyond classifying findings:
//
//   block    — the deployment can't run (the Deploy button stays disabled)
//   approve  — the user must explicitly agree (EULA, a secret to type, a
//              missing dependency AnxHost would install with its existing
//              installer)
//   warn     — worth reading; acknowledged with the approval
//   info/ok  — context
//
// Resource numbers are estimates from template defaults and the author's
// figures, and are labelled that way. The plan never installs anything,
// changes a firewall or router, or publishes a service.

const { orderServices, serviceInstanceId, summarizeRequirements, slugifyBlueprintId } = require("./blueprintModel");

const SEVERITY_ORDER = Object.freeze({ block: 0, approve: 1, warn: 2, info: 3, ok: 4 });
const DISK_HEADROOM_GB = 5;
const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

function finding(severity, code, title, detail, extra = {}) {
  return { severity, code, title, detail, ...extra };
}

function normalizePlatform(value) {
  const text = String(value || "").toLowerCase();
  if (text === "win32" || text.startsWith("windows")) return "windows";
  if (text === "linux") return "linux";
  if (text === "darwin" || text === "macos") return "macos";
  return text || null;
}

function normalizeArch(value) {
  const text = String(value || "").toLowerCase();
  if (["x64", "amd64", "x86_64"].includes(text)) return "x64";
  if (["arm64", "aarch64"].includes(text)) return "arm64";
  return text || null;
}

function platformLabel(platform) {
  return platform === "windows" ? "Windows" : platform === "linux" ? "Linux" : platform === "macos" ? "macOS" : "an unknown system";
}

function portsInUse(facts = {}, ownedIds = new Set()) {
  const used = new Map();
  for (const instance of Array.isArray(facts.instances) ? facts.instances : []) {
    if (!instance || ownedIds.has(instance.id)) continue;
    const ports = [
      ...(Array.isArray(instance.ports) ? instance.ports : []),
      instance.port,
    ].map((port) => Number(typeof port === "object" && port ? port.port || port.hostPort : port)).filter(Number.isInteger);
    for (const port of ports) used.set(port, { kind: "server", name: instance.displayName || instance.name || instance.id });
  }
  for (const container of Array.isArray(facts.containers) ? facts.containers : []) {
    if (!container || ownedIds.has(container.name)) continue;
    for (const binding of Array.isArray(container.ports) ? container.ports : []) {
      const port = Number(binding?.hostPort ?? binding?.publicPort ?? binding?.PublicPort ?? binding?.host);
      if (Number.isInteger(port)) used.set(port, { kind: "container", name: container.name || container.id });
    }
  }
  for (const port of Array.isArray(facts.listeningPorts) ? facts.listeningPorts : []) {
    const value = Number(port?.port ?? port);
    if (Number.isInteger(value) && !used.has(value)) used.set(value, { kind: "process", name: port?.process || "another program" });
  }
  return used;
}

// facts: {
//   reachable, error, health: { mode, identity: { platform, architecture,
//   agentVersion, agentArtifactVersion, hostname }, capabilities },
//   system: { platform, cpu: { cores }, memory: { total, available }, disk: { free, total } },
//   docker: { available, reason }, instances: [], containers: [], listeningPorts: [],
//   instancesUnavailable, containersUnavailable (the list couldn't be read: an
//   empty list then proves nothing),
//   dependencies: { [templateId]: { checked, ok, missing: [names] } }, instanceRoot
// }
// options: { node: { id, name, local }, deployment (existing record for a retry) }
function buildDeploymentPlan({ blueprint, catalog, facts = {}, node = {}, deployment = null, activeDeployments = [] } = {}) {
  const requirements = summarizeRequirements(blueprint, catalog);
  const order = orderServices(blueprint.services);
  const byKey = new Map(requirements.services.map((service) => [service.key, service]));
  const findings = [];
  // On a retry, services an earlier attempt finished aren't installed again:
  // they need no checks, approvals or disk space.
  const finished = new Map((deployment?.services || []).filter((entry) => entry.state === "done").map((entry) => [entry.key, entry]));
  const remaining = requirements.services.filter((service) => !finished.has(service.key));
  const remainingOrder = order.filter((key) => !finished.has(key));
  const needsDocker = remaining.some((service) => service.runtime === "docker");
  const remainingMemoryMb = remaining.reduce((sum, service) => sum + (service.memoryMb || 0), 0);
  const remainingStorageGb = remaining.reduce((sum, service) => sum + (service.storageGb || 0), 0);
  const eulas = [...new Set(remaining.map((service) => service.requiresEula).filter(Boolean))];
  const secrets = requirements.secrets.filter((secret) => !finished.has(secret.service));
  const identity = facts.health?.identity || {};
  const platform = normalizePlatform(identity.platform || facts.system?.platform);
  const arch = normalizeArch(identity.architecture);
  const agentBuild = identity.agentArtifactVersion || identity.agentVersion || null;
  const computerName = node.name || identity.hostname || node.id || "this computer";
  // Servers this deployment created on an earlier attempt are its own: a
  // retry must not see their names and ports as conflicts.
  const ownedIds = new Set((deployment?.services || [])
    .filter((entry) => entry.instanceId && (entry.createdByDeployment || (entry.installAttempted && entry.existedBefore === false)))
    .map((entry) => entry.instanceId));

  // Servers run on an Agent, and Add Server refuses the app's own entry for the
  // same reason. Installing there would create servers on the Local Agent
  // while names, backups and clean-up read the app's own list.
  if (node.local) {
    findings.push(finding("block", "AGENT_REQUIRED", `${computerName} can't run servers by itself`, "Servers run on a computer's Agent. Go back and choose a computer with one. To use this PC, set up its Local Agent in Agent Control."));
  } else if (!facts.reachable) {
    findings.push(finding("block", "AGENT_UNREACHABLE", `Can't reach ${computerName}`, facts.error || "AnxHost couldn't read this computer's Agent. Check it's on and connected, then review again."));
  }
  if (facts.reachable && facts.health && facts.health.mode && facts.health.mode !== "read-write") {
    findings.push(finding("block", "AGENT_READ_ONLY", "This computer only allows reading", "Its Agent accepts read-only requests, so AnxHost can't install anything there."));
  }
  const conflict = activeDeployments.find((entry) => entry.blueprintId === blueprint.id && entry.nodeId === node.id && (!deployment || entry.id !== deployment.id));
  if (conflict) {
    findings.push(finding("block", "DEPLOYMENT_IN_PROGRESS", "This Blueprint is already being deployed here", "Wait for that deployment to finish, or open it to retry or cancel."));
  }

  // Without the list of servers, a name or port that is taken looks free, and
  // the installer reuses an existing server of the same template.
  if (facts.reachable && facts.instancesUnavailable) {
    findings.push(finding("block", "SERVERS_UNREADABLE", `Couldn't read the servers on ${computerName}`, "AnxHost checks that no existing server has the same name or port before it installs anything. Check that the computer responds, then check again."));
  }

  // System, architecture and runtime.
  for (const key of remainingOrder) {
    const service = byKey.get(key);
    if (platform && !service.platforms.includes(platform)) {
      findings.push(finding("block", "PLATFORM_UNSUPPORTED", `${service.templateName} doesn't run on ${platformLabel(platform)}`, `${service.name} needs ${service.platforms.map(platformLabel).join(" or ")}.`, { service: key }));
    }
    if (arch === "arm64" && service.runtime === "steamcmd") {
      findings.push(finding("block", "ARCH_UNSUPPORTED", `${service.templateName} needs an x64 computer`, "SteamCMD game servers are published for x64 processors only.", { service: key }));
    } else if (arch === "arm64" && service.runtime === "docker") {
      findings.push(finding("warn", "ARCH_UNVERIFIED", `${service.templateName} may not have an ARM image`, "This computer has an ARM processor. Docker will refuse the install if the image has no ARM version.", { service: key }));
    }
  }
  if (facts.reachable && !platform) {
    findings.push(finding("warn", "PLATFORM_UNKNOWN", "Operating system not reported", "The Agent didn't say which system it runs on, so compatibility is checked during the install."));
  }
  if (needsDocker) {
    if (facts.docker?.available === true) {
      findings.push(finding("ok", "DOCKER_READY", "Docker is available", "Docker services run in containers on this computer."));
    } else if (facts.reachable) {
      findings.push(finding("block", "DOCKER_MISSING", "Docker isn't available on this computer", `${facts.docker?.reason || "Docker isn't installed or isn't running."} AnxHost doesn't install Docker for you: set it up on this computer, then review again.`));
    }
  } else if (facts.reachable && facts.containersUnavailable) {
    findings.push(finding("warn", "CONTAINERS_UNREADABLE", "Couldn't read Docker containers here", "If a container already uses one of these ports, the server that needs it won't start until you change its port."));
  }

  // Dependencies the Marketplace would need (Java, SteamCMD, .NET...).
  for (const key of remainingOrder) {
    const service = byKey.get(key);
    const check = facts.dependencies?.[service.templateId];
    if (!check || check.checked === false) {
      if (facts.reachable) findings.push(finding("warn", "DEPENDENCY_UNCHECKED", `Couldn't check what ${service.templateName} needs`, "Missing programs are reported when this service installs.", { service: key }));
      continue;
    }
    if (check.ok === false && Array.isArray(check.missing) && check.missing.length) {
      findings.push(finding("approve", "DEPENDENCY_MISSING", `${service.templateName} needs ${check.missing.join(", ")}`, `If you approve, AnxHost installs ${check.missing.join(", ")} with its existing installer before ${service.name}. Nothing is installed if you don't.`, { service: key, missing: check.missing }));
    } else if (check.ok === false) {
      findings.push(finding("warn", "DEPENDENCY_CHECK_FAILED", `Couldn't confirm what ${service.templateName} needs`, check.message || "The dependency check didn't finish.", { service: key }));
    }
  }

  // Names and ports.
  const existingIds = new Set((Array.isArray(facts.instances) ? facts.instances : []).map((instance) => instance?.id).filter(Boolean));
  const existingContainers = new Set((Array.isArray(facts.containers) ? facts.containers : []).map((container) => container?.name).filter(Boolean));
  const used = portsInUse(facts, ownedIds);
  const steps = [];
  for (const key of order) {
    const service = byKey.get(key);
    const original = blueprint.services.find((entry) => entry.key === key);
    const earlier = finished.get(key);
    const instanceId = earlier?.instanceId || serviceInstanceId(original);
    const backup = service.backup && service.backup.enabled !== false ? service.backup : null;
    const backupAction = backup ? `Back it up every ${backup.intervalHours} hour${backup.intervalHours === 1 ? "" : "s"} (${backup.type === "world" ? "world only" : "full"}, keep ${backup.keepLast || 7})` : null;
    const step = {
      key,
      name: service.name,
      instanceId,
      templateId: service.templateId,
      templateName: service.templateName,
      runtime: service.runtime,
      ports: service.ports,
      memory: service.memory,
      dependsOn: service.dependsOn,
      autoStart: service.autoStart,
      backup,
      done: Boolean(earlier),
    };
    if (earlier) {
      const backupMissing = Boolean(backup && earlier.backup && earlier.backup.state !== "done");
      steps.push({ ...step, actions: [`Installed as "${instanceId}" on an earlier attempt. It isn't installed again`, ...(backupMissing ? [backupAction] : [])] });
      continue;
    }
    if (!ownedIds.has(instanceId) && (existingIds.has(instanceId) || existingContainers.has(instanceId))) {
      findings.push(finding("block", "NAME_TAKEN", `A server named "${instanceId}" already exists here`, `Rename ${service.name} in the Blueprint, or deploy to another computer. AnxHost never replaces an existing server.`, { service: key }));
    }
    for (const port of service.ports) {
      const owner = used.get(port);
      if (owner) {
        findings.push(finding("block", "PORT_IN_USE", `Port ${port} is already used`, `${owner.kind === "server" ? "The server" : owner.kind === "container" ? "The container" : ""} ${owner.name} uses port ${port}. Change ${service.name}'s port in the Blueprint.`.trim(), { service: key, port }));
      }
    }
    steps.push({
      ...step,
      actions: [
        `Install ${service.templateName} with the Marketplace as "${instanceId}"`,
        ...(backupAction ? [backupAction] : []),
        service.autoStart ? "Start it" : "Leave it stopped until you start it",
      ],
    });
  }

  // Resources (estimates).
  const memoryTotalMb = Number.isFinite(facts.system?.memory?.total) ? Math.floor(facts.system.memory.total / MB) : null;
  const memoryAvailableMb = Number.isFinite(facts.system?.memory?.available) ? Math.floor(facts.system.memory.available / MB) : null;
  const diskFreeGb = Number.isFinite(facts.system?.disk?.free) ? Math.floor(facts.system.disk.free / GB) : null;
  if (requirements.totalMemoryMb && memoryTotalMb !== null) {
    if (requirements.totalMemoryMb > memoryTotalMb) {
      findings.push(finding("block", "MEMORY_TOO_SMALL", "Not enough memory on this computer", `The services are set to use about ${formatMb(requirements.totalMemoryMb)}, more than this computer has (${formatMb(memoryTotalMb)}). Lower their memory in the Blueprint.`));
    } else if (memoryAvailableMb !== null && remainingMemoryMb > memoryAvailableMb) {
      findings.push(finding("warn", "MEMORY_TIGHT", "Memory may be short while everything runs", `The services are set to use about ${formatMb(remainingMemoryMb)}; ${formatMb(memoryAvailableMb)} is free right now. They install, but running them all at once may slow this computer down.`));
    }
  }
  if (remainingStorageGb && diskFreeGb !== null) {
    if (remainingStorageGb > diskFreeGb) {
      findings.push(finding("block", "DISK_TOO_SMALL", "Not enough free disk space", `About ${remainingStorageGb} GB is needed and ${diskFreeGb} GB is free.`));
    } else if (remainingStorageGb + DISK_HEADROOM_GB > diskFreeGb) {
      findings.push(finding("warn", "DISK_TIGHT", "Disk space will be tight", `About ${remainingStorageGb} GB is needed and ${diskFreeGb} GB is free. Leave room for backups and updates.`));
    }
  } else if (facts.reachable && diskFreeGb === null) {
    findings.push(finding("info", "DISK_UNKNOWN", "Free disk space not reported", "Disk space is checked again when each service installs."));
  }

  // Approvals the user gives at deploy time.
  for (const eula of eulas) {
    findings.push(finding("approve", "EULA_REQUIRED", eula === "minecraft" ? "Accept the Minecraft EULA" : `Accept the ${eula} licence`, eula === "minecraft" ? "Minecraft servers only start after you accept Mojang's EULA (aka.ms/MinecraftEULA). A Blueprint never accepts it for you." : "You accept the licence when you deploy."));
  }
  for (const secret of secrets) {
    findings.push(finding("approve", "SECRET_REQUIRED", `Enter ${secret.label}`, `${byKey.get(secret.service)?.name || secret.service} needs ${secret.label} (reference "${secret.ref}"). You type it when you deploy; it goes straight to the server's secret store and is never saved in the Blueprint.`, { service: secret.service, setting: secret.setting, ref: secret.ref, required: secret.required }));
  }

  // Context: what stays as it is.
  const instanceCount = Array.isArray(facts.instances) ? facts.instances.length : 0;
  const containerCount = Array.isArray(facts.containers) ? facts.containers.length : 0;
  if (facts.reachable && !facts.instancesUnavailable) {
    const serverText = `${instanceCount} server${instanceCount === 1 ? "" : "s"}`;
    // Docker that is off or couldn't be read lists nothing; that isn't "0".
    const containersKnown = facts.docker?.available === true || containerCount > 0;
    const title = instanceCount || containerCount
      ? `${serverText}${containersKnown ? ` and ${containerCount} container${containerCount === 1 ? "" : "s"}` : ""} already here`
      : containersKnown ? "Nothing else runs here yet" : "No servers here yet";
    findings.push(finding("info", "EXISTING_WORKLOADS", title, "Existing servers and containers aren't stopped, changed or removed."));
  }
  // Servers and Docker's port mappings listen on every address of the computer.
  findings.push(finding("info", "NETWORK_REACH", "Who can connect", `Anyone who can reach this computer may be able to use these ports: usually only your own network, but the whole internet if it has a public address, as rented servers do. AnxHost doesn't change the firewall or router.${needsDocker ? " On Linux, Docker opens its ports past firewalls such as ufw." : ""} To share a server on purpose, use Network.`));
  if (facts.instanceRoot) {
    findings.push(finding("info", "STORAGE_LOCATION", "Where files go", `Into the Agent's server folder (${facts.instanceRoot}). Write access is confirmed when the first service installs.`));
  }

  findings.sort((left, right) => SEVERITY_ORDER[left.severity] - SEVERITY_ORDER[right.severity]);
  const blocking = findings.filter((entry) => entry.severity === "block");
  const resources = {
    label: "Estimates from the Blueprint and template defaults, not measurements.",
    memoryMb: remainingMemoryMb || null,
    memoryTotalMb,
    memoryAvailableMb,
    storageGb: remainingStorageGb || null,
    diskFreeGb,
  };
  const resourceText = describePlanResources(resources);
  return {
    blueprintId: blueprint.id,
    blueprintName: blueprint.name,
    deploymentKey: `${slugifyBlueprintId(blueprint.id)}@${node.id || "local"}`,
    computer: {
      nodeId: node.id || null,
      name: computerName,
      local: node.local === true,
      platform,
      platformLabel: platform ? platformLabel(platform) : "Unknown",
      architecture: arch,
      agentBuild,
      cpuCores: Number.isFinite(facts.system?.cpu?.cores) ? facts.system.cpu.cores : null,
    },
    resources: {
      ...resources,
      memoryText: resourceText.memory,
      diskText: resourceText.disk,
    },
    steps,
    findings,
    canDeploy: blocking.length === 0,
    approvals: findings.filter((entry) => entry.severity === "approve").map((entry) => entry.code),
    needsDependencyApproval: findings.some((entry) => entry.code === "DEPENDENCY_MISSING"),
    eulas,
    secrets,
    interruptions: [
      "Existing servers and containers keep running.",
      needsDocker ? "Docker downloads images; the first install can use a lot of bandwidth." : null,
      remaining.some((service) => service.runtime === "steamcmd") ? "SteamCMD downloads the game files; this can take several minutes." : null,
    ].filter(Boolean),
  };
}

function formatMb(value) {
  if (!Number.isFinite(value)) return "unknown";
  return value >= 1024 ? `${(value / 1024).toFixed(value % 1024 === 0 ? 0 : 1)} GB` : `${value} MB`;
}

// The review's "Memory needed" and "Disk needed" lines. A computer that is
// offline or doesn't report a figure must read as "not reported", never as a
// placeholder inside the sentence (Build 219 RC1 acceptance showed
// "1 GB of Not set (Not set free now)" for the offline VPS).
function describePlanResources(resources = {}) {
  const known = (value) => Number.isFinite(value) && value > 0;
  let memory = "Not set in the Blueprint";
  if (known(resources.memoryMb)) {
    memory = formatMb(resources.memoryMb);
    if (known(resources.memoryTotalMb)) {
      memory += ` of ${formatMb(resources.memoryTotalMb)}`;
      if (Number.isFinite(resources.memoryAvailableMb) && resources.memoryAvailableMb >= 0) memory += ` (${formatMb(resources.memoryAvailableMb)} free now)`;
    } else {
      memory += " (memory not reported)";
    }
  }
  let disk = "Not set in the Blueprint";
  if (known(resources.storageGb)) {
    disk = `About ${resources.storageGb} GB`;
    disk += Number.isFinite(resources.diskFreeGb) && resources.diskFreeGb >= 0 ? ` of ${resources.diskFreeGb} GB free` : " (free space not reported)";
  }
  return { memory, disk };
}

module.exports = {
  SEVERITY_ORDER,
  buildDeploymentPlan,
  describePlanResources,
  formatMb,
  normalizeArch,
  normalizePlatform,
  serviceInstanceId,
};
