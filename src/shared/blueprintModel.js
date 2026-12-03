"use strict";

// Build 219-A1: Infrastructure Blueprints (docs/anxhost/BLUEPRINTS.md).
//
// A Blueprint is a reusable, declarative, versioned description of an
// environment: which reviewed Marketplace templates to install, on which
// ports, with how much memory, in which order, with which secret references
// and backup schedules. It is a thin layer over the existing Marketplace:
// deployment calls the same install path the Add Server page uses.
//
// Safety model (why the validator is strict):
// - Every key is allow-listed. An unknown key anywhere refuses the whole
//   document, so an imported Blueprint can never smuggle a command, script,
//   image, download URL, path, startup argument or environment block.
// - Everything that runs comes from the reviewed catalog that ships with the
//   app, chosen by template id. Templates that need a local file, program
//   arguments or a destination path are not Blueprint-compatible.
// - Secrets are references only (`{ setting, ref }`) to secrets the template
//   itself declares. The value is typed at deploy time and never stored.
//
// Pure module: no fs, no Electron. Used by the main process, the renderer
// (through the service's results) and Node smokes.

const BLUEPRINT_FORMAT = "anxhost.blueprint";
const BLUEPRINT_FORMAT_VERSION = 1;

const LIMITS = Object.freeze({
  maxDocumentBytes: 64 * 1024,
  maxServices: 8,
  maxNameLength: 80,
  maxDescriptionLength: 600,
  maxServiceNameLength: 60,
  maxDependsOn: 7,
  maxSecretsPerService: 4,
  maxPortsPerService: 8,
  minPort: 1024,
  maxPort: 65535,
  maxStorageGb: 4096,
  maxIntervalHours: 24 * 30,
  maxKeepLast: 100,
  maxAgeDays: 365,
});

const SOURCE_KINDS = Object.freeze(["builtin", "user", "imported", "saved-environment"]);

const TOP_LEVEL_KEYS = new Set([
  "format", "formatVersion", "id", "name", "description", "version",
  "createdAt", "updatedAt", "source", "services",
]);
const SOURCE_KEYS = new Set(["kind", "fromServer"]);
const SERVICE_KEYS = new Set([
  "key", "name", "templateId", "dependsOn", "ports", "memory",
  "minecraftVersion", "storageGb", "secrets", "backup", "autoStart",
]);
const SECRET_KEYS = new Set(["setting", "ref", "label"]);
const BACKUP_KEYS = new Set(["enabled", "type", "intervalHours", "keepLast", "maxAgeDays"]);

// Template features that make a template unusable from a Blueprint, with the
// reason shown to the user. Each one would need a local file, a free-form
// argument or a destination path, none of which a portable definition may
// carry.
const INCOMPATIBLE_CONFIGURATION_FIELDS = Object.freeze({
  applicationFile: "it needs a file chosen on this PC",
  programArguments: "it takes free-form program arguments",
  hostFolder: "it needs a folder on the destination computer",
});

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const KEY_PATTERN = /^[a-z][a-z0-9-]{0,30}[a-z0-9]$|^[a-z]$/;
const TEMPLATE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const SECRET_REF_PATTERN = /^[a-z][a-z0-9-]{1,47}$/;
const SETTING_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const VERSION_PATTERN = /^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$/;
const MEMORY_PATTERN = /^[1-9][0-9]{0,5}[MG]$/;
const MINECRAFT_VERSION_PATTERN = /^(latest|[0-9]{1,2}\.[0-9]{1,3}(\.[0-9]{1,3})?)$/;
const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
// Control characters, bidi overrides and zero-width characters never belong
// in a name or description that is shown to the user.
const UNSAFE_TEXT = /[\u0000-\u001f\u007f‪-‮⁦-⁩​-‏﻿]/;
// A key that names a secret. Used to refuse literals that look like secrets
// wherever a value could be carried, and to drop them from exports.
const SECRET_NAME = /(pass(word|wd|phrase)?|secret|token|api[_-]?key|private[_-]?key|credential|cert(ificate)?|auth[_-]?key|session|cookie)/i;

function blueprintError(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  error.details = details;
  return error;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function checkKeys(value, allowed, where, errors) {
  if (!isPlainObject(value)) {
    errors.push({ path: where, code: "BLUEPRINT_NOT_OBJECT", message: `${where} must be an object.` });
    return false;
  }
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      const looksLikeCommand = /command|script|exec|shell|args|argument|entry|image|url|download|path|folder|env/i.test(key);
      errors.push({
        path: `${where}.${key}`,
        code: looksLikeCommand ? "BLUEPRINT_FORBIDDEN_FIELD" : "BLUEPRINT_UNKNOWN_FIELD",
        message: looksLikeCommand
          ? `${where}.${key} is not allowed. Blueprints cannot carry commands, images, downloads, paths or environment blocks.`
          : `${where}.${key} is not a Blueprint field.`,
      });
    }
  }
  return true;
}

function checkText(value, { path, max, required = false }, errors) {
  if (value === undefined || value === null || value === "") {
    if (required) errors.push({ path, code: "BLUEPRINT_REQUIRED", message: `${path} is required.` });
    return;
  }
  if (typeof value !== "string") {
    errors.push({ path, code: "BLUEPRINT_INVALID_TEXT", message: `${path} must be text.` });
    return;
  }
  if (!value.trim() && required) errors.push({ path, code: "BLUEPRINT_REQUIRED", message: `${path} is required.` });
  if (value.length > max) errors.push({ path, code: "BLUEPRINT_TEXT_TOO_LONG", message: `${path} is longer than ${max} characters.` });
  if (UNSAFE_TEXT.test(value)) errors.push({ path, code: "BLUEPRINT_UNSAFE_TEXT", message: `${path} contains control or invisible characters.` });
}

function checkInteger(value, { path, min, max }, errors) {
  if (!Number.isInteger(value) || value < min || value > max) {
    errors.push({ path, code: "BLUEPRINT_INVALID_NUMBER", message: `${path} must be a whole number from ${min} to ${max}.` });
    return false;
  }
  return true;
}

// Names of the fields a person can change, as the Blueprint editor shows
// them. Anything else (keys, unknown or forbidden fields) can only come from a
// hand-written file, so its message keeps the exact place in that file.
const TOP_LEVEL_LABELS = Object.freeze({ name: "Name", description: "Description" });
const SERVICE_LABELS = Object.freeze({
  name: "Server name",
  ports: "Ports",
  memory: "Memory",
  minecraftVersion: "Minecraft version",
  "backup.intervalHours": "Scheduled backups \"Every (hours)\"",
  "backup.keepLast": "Scheduled backups \"Keep the last\"",
});

// The name is the author's text: use it only when it is a valid one.
function usableServiceName(service) {
  const name = service?.name;
  return typeof name === "string" && name.trim() && name.length <= LIMITS.maxServiceNameLength && !UNSAFE_TEXT.test(name) ? name.trim() : null;
}

// A service as the person sees it. Keys are never shown in the editor, so
// messages about two services use their names, with the place in the list
// when two share one name.
function describeService(key, services) {
  const list = services.filter(isPlainObject);
  const index = list.findIndex((service) => service.key === key);
  if (index < 0) return String(key);
  const name = usableServiceName(list[index]);
  if (!name) return `Service ${index + 1}`;
  return list.filter((service) => usableServiceName(service) === name).length > 1 ? `${name} (service ${index + 1})` : name;
}

// The server id the Marketplace creates for a service. Mirrors the install
// path's slugify(options.id || options.name), so validation, the planner and
// the deployment all check the name the install will use.
function serviceInstanceId(service) {
  return String(service?.name || service?.key || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || service?.key;
}

// A name for a new service that doesn't install over one already in the list.
function uniqueServiceName(name, services) {
  const taken = new Set(services.map(serviceInstanceId));
  let candidate = name;
  for (let suffix = 2; taken.has(serviceInstanceId({ name: candidate })); suffix += 1) {
    // Room for the number within the 48 characters the installer keeps.
    candidate = `${name.slice(0, 40).trim()} ${suffix}`;
  }
  return candidate;
}

function describeErrorPath(path, services) {
  if (Object.hasOwn(TOP_LEVEL_LABELS, path)) return TOP_LEVEL_LABELS[path];
  const match = /^services\[(\d+)\]\.(.+)$/.exec(path);
  if (!match) return null;
  const field = /^ports\[\d+\]$/.test(match[2]) ? "Port" : /^secrets\[\d+\]\.ref$/.test(match[2]) ? "Reference name" : Object.hasOwn(SERVICE_LABELS, match[2]) ? SERVICE_LABELS[match[2]] : null;
  if (!field) return null;
  const name = Array.isArray(services) ? usableServiceName(services[Number(match[1])]) : null;
  return `${name || `Service ${Number(match[1]) + 1}`}: ${field}`;
}

// `path` stays machine-readable; only the message is put in the user's words.
function withReadableMessages(errors, services) {
  return errors.map((error) => {
    const label = describeErrorPath(error.path, services);
    return label && error.message.startsWith(`${error.path} `) ? { ...error, message: `${label}${error.message.slice(error.path.length)}` } : error;
  });
}

// Whether a catalog template can be used from a Blueprint, and if not, why.
function templateBlueprintCompatibility(template) {
  if (!template || typeof template !== "object") return { compatible: false, reason: "it isn't in the Marketplace catalog" };
  if (template.disabled || template.comingSoon) return { compatible: false, reason: template.comingSoonMessage || "it isn't available yet" };
  if (template.invalidManifest) return { compatible: false, reason: "its Marketplace definition is invalid" };
  if (template.importFile) return { compatible: false, reason: INCOMPATIBLE_CONFIGURATION_FIELDS.applicationFile };
  if (template.provider || template.providerProjectId) return { compatible: false, reason: "modpacks are installed from their provider page" };
  const fields = Array.isArray(template.configurationSchema) ? template.configurationSchema : [];
  for (const [field, reason] of Object.entries(INCOMPATIBLE_CONFIGURATION_FIELDS)) {
    if (fields.includes(field)) return { compatible: false, reason };
  }
  return { compatible: true, reason: null };
}

// Platforms a template can run on. Its `platforms` map holds per-platform
// overrides of the base template; an entry with `disabled: true` means the
// platform is not supported. A platform without an entry uses the base
// template. The install path still checks at install time.
function templatePlatforms(template) {
  const map = template && isPlainObject(template.platforms) ? template.platforms : {};
  return ["linux", "windows"].filter((platform) => map[platform]?.disabled !== true);
}

function templateRuntime(template) {
  if (!template) return "unknown";
  if (template.runtime === "docker" || template.downloadSource?.type === "docker" || template.compose) return "docker";
  if (template.installer?.type === "steamcmd" || template.runtime === "steamcmd") return "steamcmd";
  if (template.category === "Minecraft" || template.runtime === "java-runtime" || template.instanceType === "java") return "java";
  return template.runtime || "native";
}

function parseMemoryMb(value) {
  const match = String(value || "").trim().match(/^([1-9][0-9]{0,5})([kKmMgG]?)$/);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2].toUpperCase();
  if (unit === "G") return amount * 1024;
  if (unit === "K") return Math.ceil(amount / 1024);
  return amount;
}

function validateService(service, index, { catalog }, errors) {
  const where = `services[${index}]`;
  if (!checkKeys(service, SERVICE_KEYS, where, errors)) return null;
  if (typeof service.key !== "string" || !KEY_PATTERN.test(service.key)) {
    errors.push({ path: `${where}.key`, code: "BLUEPRINT_INVALID_KEY", message: `${where}.key must be 1 to 32 lowercase letters, digits or dashes, starting with a letter.` });
  }
  checkText(service.name, { path: `${where}.name`, max: LIMITS.maxServiceNameLength, required: true }, errors);
  let template = null;
  if (typeof service.templateId !== "string" || !TEMPLATE_ID_PATTERN.test(service.templateId)) {
    errors.push({ path: `${where}.templateId`, code: "BLUEPRINT_INVALID_TEMPLATE", message: `${where}.templateId must be a Marketplace template id.` });
  } else if (catalog) {
    template = catalog.get(service.templateId) || null;
    const compatibility = templateBlueprintCompatibility(template);
    if (!template) {
      errors.push({ path: `${where}.templateId`, code: "BLUEPRINT_TEMPLATE_NOT_FOUND", message: `${service.templateId} isn't in this app's Marketplace catalog.` });
    } else if (!compatibility.compatible) {
      errors.push({ path: `${where}.templateId`, code: "BLUEPRINT_TEMPLATE_INCOMPATIBLE", message: `${template.displayName || service.templateId} can't be used in a Blueprint: ${compatibility.reason}.` });
    }
  }
  if (service.dependsOn !== undefined) {
    if (!Array.isArray(service.dependsOn) || service.dependsOn.length > LIMITS.maxDependsOn || service.dependsOn.some((key) => typeof key !== "string" || !KEY_PATTERN.test(key))) {
      errors.push({ path: `${where}.dependsOn`, code: "BLUEPRINT_INVALID_DEPENDENCY", message: `${where}.dependsOn must list service keys.` });
    }
  }
  if (service.ports !== undefined) {
    const maxPorts = Array.isArray(template?.defaultPorts) && template.defaultPorts.length ? template.defaultPorts.length : LIMITS.maxPortsPerService;
    if (!Array.isArray(service.ports) || service.ports.length === 0 || service.ports.length > Math.min(maxPorts, LIMITS.maxPortsPerService)) {
      errors.push({ path: `${where}.ports`, code: "BLUEPRINT_INVALID_PORTS", message: `${where}.ports must list 1 to ${Math.min(maxPorts, LIMITS.maxPortsPerService)} ports.` });
    } else {
      service.ports.forEach((port, portIndex) => checkInteger(port, { path: `${where}.ports[${portIndex}]`, min: LIMITS.minPort, max: LIMITS.maxPort }, errors));
      if (new Set(service.ports).size !== service.ports.length) errors.push({ path: `${where}.ports`, code: "BLUEPRINT_DUPLICATE_PORT", message: `${where}.ports lists the same port twice.` });
    }
  }
  if (service.memory !== undefined && (typeof service.memory !== "string" || !MEMORY_PATTERN.test(service.memory))) {
    errors.push({ path: `${where}.memory`, code: "BLUEPRINT_INVALID_MEMORY", message: `${where}.memory must look like 512M or 4G.` });
  }
  if (service.minecraftVersion !== undefined) {
    if (typeof service.minecraftVersion !== "string" || !MINECRAFT_VERSION_PATTERN.test(service.minecraftVersion)) {
      errors.push({ path: `${where}.minecraftVersion`, code: "BLUEPRINT_INVALID_VERSION", message: `${where}.minecraftVersion must be "latest" or a version such as 1.21.4.` });
    } else if (template && template.category !== "Minecraft") {
      errors.push({ path: `${where}.minecraftVersion`, code: "BLUEPRINT_INVALID_VERSION", message: `${where}.minecraftVersion only applies to Minecraft servers.` });
    }
  }
  if (service.storageGb !== undefined) checkInteger(service.storageGb, { path: `${where}.storageGb`, min: 1, max: LIMITS.maxStorageGb }, errors);
  if (service.autoStart !== undefined && typeof service.autoStart !== "boolean") {
    errors.push({ path: `${where}.autoStart`, code: "BLUEPRINT_INVALID_FLAG", message: `${where}.autoStart must be true or false.` });
  }
  if (service.secrets !== undefined) {
    if (!Array.isArray(service.secrets) || service.secrets.length > LIMITS.maxSecretsPerService) {
      errors.push({ path: `${where}.secrets`, code: "BLUEPRINT_INVALID_SECRETS", message: `${where}.secrets must list at most ${LIMITS.maxSecretsPerService} secret references.` });
    } else {
      // With the catalog, only secrets the template declares can be referenced
      // (a template that declares none takes none). Without it, structure only.
      const declared = template ? (Array.isArray(template.userSecrets) ? template.userSecrets.map((secret) => secret.setting) : []) : null;
      service.secrets.forEach((secret, secretIndex) => {
        const secretWhere = `${where}.secrets[${secretIndex}]`;
        if (!checkKeys(secret, SECRET_KEYS, secretWhere, errors)) return;
        if (typeof secret.setting !== "string" || !SETTING_PATTERN.test(secret.setting)) {
          errors.push({ path: `${secretWhere}.setting`, code: "BLUEPRINT_INVALID_SECRET", message: `${secretWhere}.setting must name a secret the template declares.` });
        } else if (declared && !declared.includes(secret.setting)) {
          errors.push({ path: `${secretWhere}.setting`, code: "BLUEPRINT_SECRET_NOT_DECLARED", message: `${template.displayName || service.templateId} doesn't take a secret named ${secret.setting}.` });
        }
        if (typeof secret.ref !== "string" || !SECRET_REF_PATTERN.test(secret.ref)) {
          errors.push({ path: `${secretWhere}.ref`, code: "BLUEPRINT_INVALID_SECRET_REF", message: `${secretWhere}.ref must look like discord-bot-token (lowercase letters, digits and dashes), never the secret itself.` });
        }
        checkText(secret.label, { path: `${secretWhere}.label`, max: 60 }, errors);
      });
    }
  }
  if (service.backup !== undefined && template && templateRuntime(template) === "docker") {
    // Scheduled backups are per server on the Agent; Docker services keep
    // their data in volumes managed from the Docker page.
    errors.push({ path: `${where}.backup`, code: "BLUEPRINT_BACKUP_UNSUPPORTED", message: `${template.displayName || service.templateId} runs in Docker; its data lives in Docker volumes, which scheduled server backups don't cover.` });
  } else if (service.backup !== undefined && checkKeys(service.backup, BACKUP_KEYS, `${where}.backup`, errors)) {
    const backup = service.backup;
    if (backup.enabled !== undefined && typeof backup.enabled !== "boolean") errors.push({ path: `${where}.backup.enabled`, code: "BLUEPRINT_INVALID_FLAG", message: `${where}.backup.enabled must be true or false.` });
    if (backup.type !== undefined && !["full", "world"].includes(backup.type)) errors.push({ path: `${where}.backup.type`, code: "BLUEPRINT_INVALID_BACKUP", message: `${where}.backup.type must be "full" or "world".` });
    checkInteger(backup.intervalHours, { path: `${where}.backup.intervalHours`, min: 1, max: LIMITS.maxIntervalHours }, errors);
    if (backup.keepLast !== undefined) checkInteger(backup.keepLast, { path: `${where}.backup.keepLast`, min: 1, max: LIMITS.maxKeepLast }, errors);
    if (backup.maxAgeDays !== undefined) checkInteger(backup.maxAgeDays, { path: `${where}.backup.maxAgeDays`, min: 1, max: LIMITS.maxAgeDays }, errors);
  }
  return template;
}

// Topological order of service keys (dependencies first). Throws on a cycle
// or an unknown dependency. Ties keep the document order, so the order the
// author wrote is respected wherever dependencies allow.
function orderServices(services = []) {
  const keys = services.map((service) => service.key);
  const byKey = new Map(services.map((service) => [service.key, service]));
  const ordered = [];
  const state = new Map();
  const visit = (key, trail) => {
    if (state.get(key) === "done") return;
    if (state.get(key) === "visiting") {
      throw blueprintError("BLUEPRINT_DEPENDENCY_CYCLE", `Services depend on each other in a loop: ${[...trail, key].join(" → ")}.`, { cycle: [...trail, key] });
    }
    const service = byKey.get(key);
    if (!service) throw blueprintError("BLUEPRINT_UNKNOWN_DEPENDENCY", `${trail[trail.length - 1]} depends on ${key}, which isn't in this Blueprint.`, { key });
    state.set(key, "visiting");
    for (const dependency of service.dependsOn || []) visit(dependency, [...trail, key]);
    state.set(key, "done");
    ordered.push(key);
  };
  for (const key of keys) visit(key, []);
  return ordered;
}

// Validate a Blueprint document. `catalog` is a Map of template id → template
// (pass null to check structure only). Returns { ok, errors, blueprint, order }.
// Never throws for bad input; throws only for a programming error.
function validateBlueprint(input, { catalog = null, allowBuiltinSource = false } = {}) {
  const errors = [];
  let document = input;
  if (typeof input === "string") {
    if (Buffer.byteLength(input, "utf8") > LIMITS.maxDocumentBytes) {
      return { ok: false, errors: [{ path: "", code: "BLUEPRINT_TOO_LARGE", message: `A Blueprint file can be at most ${LIMITS.maxDocumentBytes / 1024} KB.` }], blueprint: null, order: [] };
    }
    try {
      document = JSON.parse(input);
    } catch {
      return { ok: false, errors: [{ path: "", code: "BLUEPRINT_INVALID_JSON", message: "This file isn't valid JSON." }], blueprint: null, order: [] };
    }
  } else {
    try {
      if (Buffer.byteLength(JSON.stringify(input) || "", "utf8") > LIMITS.maxDocumentBytes) {
        return { ok: false, errors: [{ path: "", code: "BLUEPRINT_TOO_LARGE", message: `A Blueprint can be at most ${LIMITS.maxDocumentBytes / 1024} KB.` }], blueprint: null, order: [] };
      }
    } catch {
      return { ok: false, errors: [{ path: "", code: "BLUEPRINT_INVALID_JSON", message: "This Blueprint can't be read." }], blueprint: null, order: [] };
    }
  }
  if (!checkKeys(document, TOP_LEVEL_KEYS, "blueprint", errors)) return { ok: false, errors, blueprint: null, order: [] };
  if (document.format !== BLUEPRINT_FORMAT) errors.push({ path: "format", code: "BLUEPRINT_WRONG_FORMAT", message: `This isn't an AnxHost Blueprint (format must be "${BLUEPRINT_FORMAT}").` });
  if (document.formatVersion !== BLUEPRINT_FORMAT_VERSION) {
    errors.push({
      path: "formatVersion",
      code: Number.isInteger(document.formatVersion) && document.formatVersion > BLUEPRINT_FORMAT_VERSION ? "BLUEPRINT_NEWER_FORMAT" : "BLUEPRINT_WRONG_FORMAT",
      message: Number.isInteger(document.formatVersion) && document.formatVersion > BLUEPRINT_FORMAT_VERSION
        ? "This Blueprint was made by a newer AnxHost. Update AnxHost to open it."
        : `formatVersion must be ${BLUEPRINT_FORMAT_VERSION}.`,
    });
  }
  if (document.id !== undefined && (typeof document.id !== "string" || !ID_PATTERN.test(document.id))) {
    errors.push({ path: "id", code: "BLUEPRINT_INVALID_ID", message: "id must be 3 to 64 lowercase letters, digits or dashes." });
  }
  checkText(document.name, { path: "name", max: LIMITS.maxNameLength, required: true }, errors);
  checkText(document.description, { path: "description", max: LIMITS.maxDescriptionLength }, errors);
  if (document.version !== undefined && (typeof document.version !== "string" || !VERSION_PATTERN.test(document.version))) {
    errors.push({ path: "version", code: "BLUEPRINT_INVALID_VERSION", message: "version must look like 1.0.0." });
  }
  for (const field of ["createdAt", "updatedAt"]) {
    if (document[field] !== undefined && (typeof document[field] !== "string" || !ISO_PATTERN.test(document[field]))) {
      errors.push({ path: field, code: "BLUEPRINT_INVALID_DATE", message: `${field} must be an ISO date.` });
    }
  }
  if (document.source !== undefined && checkKeys(document.source, SOURCE_KEYS, "source", errors)) {
    if (!SOURCE_KINDS.includes(document.source.kind)) errors.push({ path: "source.kind", code: "BLUEPRINT_INVALID_SOURCE", message: `source.kind must be one of ${SOURCE_KINDS.join(", ")}.` });
    if (document.source.kind === "builtin" && !allowBuiltinSource) errors.push({ path: "source.kind", code: "BLUEPRINT_INVALID_SOURCE", message: "Only Blueprints that ship with AnxHost are built in." });
    checkText(document.source.fromServer, { path: "source.fromServer", max: LIMITS.maxServiceNameLength }, errors);
  }
  const services = document.services;
  const templates = new Map();
  if (!Array.isArray(services) || services.length === 0) {
    errors.push({ path: "services", code: "BLUEPRINT_NO_SERVICES", message: "A Blueprint needs at least one service." });
  } else if (services.length > LIMITS.maxServices) {
    errors.push({ path: "services", code: "BLUEPRINT_TOO_MANY_SERVICES", message: `A Blueprint can have at most ${LIMITS.maxServices} services.` });
  } else {
    services.forEach((service, index) => {
      const template = validateService(service, index, { catalog }, errors);
      if (template && isPlainObject(service)) templates.set(service.key, template);
    });
    const keys = services.filter(isPlainObject).map((service) => service.key);
    const duplicates = keys.filter((key, index) => keys.indexOf(key) !== index);
    if (duplicates.length) errors.push({ path: "services", code: "BLUEPRINT_DUPLICATE_KEY", message: `Two services use the key ${duplicates[0]}.` });
    services.filter(isPlainObject).forEach((service, index) => {
      for (const dependency of Array.isArray(service.dependsOn) ? service.dependsOn : []) {
        if (dependency === service.key) errors.push({ path: `services[${index}].dependsOn`, code: "BLUEPRINT_SELF_DEPENDENCY", message: `${service.key} can't depend on itself.` });
        else if (!keys.includes(dependency)) errors.push({ path: `services[${index}].dependsOn`, code: "BLUEPRINT_UNKNOWN_DEPENDENCY", message: `${service.key} depends on ${dependency}, which isn't in this Blueprint.` });
      }
    });
    // Two services in one Blueprint can never share a host port: they run on
    // one computer.
    const portOwners = new Map();
    services.filter(isPlainObject).forEach((service) => {
      const ports = Array.isArray(service.ports) ? service.ports : (templates.get(service.key)?.defaultPorts || []);
      for (const port of ports) {
        if (!Number.isInteger(port)) continue;
        if (portOwners.has(port) && portOwners.get(port) !== service.key) {
          errors.push({ path: "services", code: "BLUEPRINT_PORT_CLASH", message: `${describeService(portOwners.get(port), services)} and ${describeService(service.key, services)} both use port ${port}. Give one of them another port.`, port });
        } else {
          portOwners.set(port, service.key);
        }
      }
    });
    // Nor can they share a name: both would be installed under one server id,
    // and the installer reuses an existing server of the same template.
    const idOwners = new Map();
    services.filter(isPlainObject).forEach((service) => {
      const name = usableServiceName(service);
      if (!name) return;
      const id = serviceInstanceId(service);
      const other = idOwners.get(id);
      if (!other) {
        idOwners.set(id, name);
        return;
      }
      errors.push({
        path: "services",
        code: "BLUEPRINT_DUPLICATE_NAME",
        message: other.toLowerCase() === name.toLowerCase()
          ? `Two servers are named ${other}. Give each its own name.`
          : `${other} and ${name} would both be installed as "${id}". Give one of them another name.`,
        instanceId: id,
      });
    });
  }
  let order = [];
  if (!errors.length) {
    try {
      order = orderServices(services);
    } catch (error) {
      const cycle = Array.isArray(error.details?.cycle) ? error.details.cycle : null;
      errors.push({
        path: "services",
        code: error.code || "BLUEPRINT_DEPENDENCY_CYCLE",
        message: cycle ? `Services wait for each other in a loop: ${cycle.map((key) => describeService(key, services)).join(" → ")}. Clear one "Install after" box.` : error.message,
      });
    }
  }
  if (errors.length) return { ok: false, errors: withReadableMessages(errors, services), blueprint: null, order: [] };
  return { ok: true, errors: [], blueprint: normalizeBlueprint(document), order };
}

// A clean copy with only known fields, defaults made explicit where the
// deployment relies on them. Never adds anything the author didn't write
// except defaults that are documented (autoStart false, backup type full).
function normalizeBlueprint(document) {
  const copy = {
    format: BLUEPRINT_FORMAT,
    formatVersion: BLUEPRINT_FORMAT_VERSION,
    id: document.id,
    name: document.name.trim(),
    description: typeof document.description === "string" ? document.description.trim() : "",
    version: document.version || "1.0.0",
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
    source: document.source ? { kind: document.source.kind, ...(document.source.fromServer ? { fromServer: document.source.fromServer } : {}) } : { kind: "user" },
    services: document.services.map((service) => {
      const next = { key: service.key, name: service.name.trim(), templateId: service.templateId };
      if (Array.isArray(service.dependsOn) && service.dependsOn.length) next.dependsOn = [...service.dependsOn];
      if (Array.isArray(service.ports)) next.ports = [...service.ports];
      if (service.memory) next.memory = service.memory;
      if (service.minecraftVersion) next.minecraftVersion = service.minecraftVersion;
      if (service.storageGb) next.storageGb = service.storageGb;
      next.autoStart = service.autoStart === true;
      if (Array.isArray(service.secrets) && service.secrets.length) {
        next.secrets = service.secrets.map((secret) => ({ setting: secret.setting, ref: secret.ref, ...(secret.label ? { label: secret.label } : {}) }));
      }
      if (service.backup) {
        next.backup = {
          enabled: service.backup.enabled !== false,
          type: service.backup.type === "world" ? "world" : "full",
          intervalHours: service.backup.intervalHours,
          ...(service.backup.keepLast ? { keepLast: service.backup.keepLast } : {}),
          ...(service.backup.maxAgeDays ? { maxAgeDays: service.backup.maxAgeDays } : {}),
        };
      }
      return next;
    }),
  };
  for (const key of Object.keys(copy)) if (copy[key] === undefined) delete copy[key];
  return copy;
}

// The document written to an export file. Built from the normalized model,
// so nothing outside the allow-list can appear. Drops the local id and
// timestamps (the destination assigns its own) and marks the source.
function exportBlueprint(blueprint) {
  const normalized = normalizeBlueprint(blueprint);
  const exported = {
    format: BLUEPRINT_FORMAT,
    formatVersion: BLUEPRINT_FORMAT_VERSION,
    name: normalized.name,
    description: normalized.description,
    version: normalized.version,
    services: normalized.services,
  };
  // Defence in depth: refuse to write anything that looks like a secret
  // value. The model only carries references, so this never fires for a
  // valid Blueprint; it guards against a future field slipping through.
  const text = JSON.stringify(exported);
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----|\bgh[pousr]_[A-Za-z0-9]{20,}|\bsk-[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./.test(text)) {
    throw blueprintError("BLUEPRINT_EXPORT_SECRET", "This Blueprint contains something that looks like a secret, so it wasn't exported.");
  }
  return exported;
}

// What a Blueprint needs, from the catalog: runtimes, ports, memory and disk
// estimates, secrets to provide, EULAs to accept, and backups it will set up.
// Estimates are labelled as such by the caller; they come from template
// defaults and the author's numbers, not from measurement.
function summarizeRequirements(blueprint, catalog) {
  const services = blueprint.services.map((service) => {
    const template = catalog?.get(service.templateId) || null;
    const ports = Array.isArray(service.ports) ? service.ports : (Array.isArray(template?.defaultPorts) ? template.defaultPorts.filter(Number.isInteger) : []);
    const memory = service.memory || template?.defaultRam || null;
    return {
      key: service.key,
      name: service.name,
      templateId: service.templateId,
      templateName: template?.displayName || service.templateId,
      category: template?.category || null,
      runtime: templateRuntime(template),
      platforms: templatePlatforms(template),
      ports,
      memory,
      memoryMb: parseMemoryMb(memory),
      storageGb: service.storageGb || null,
      dependsOn: service.dependsOn || [],
      secrets: (service.secrets || []).map((secret) => {
        const declared = (template?.userSecrets || []).find((entry) => entry.setting === secret.setting) || {};
        return { setting: secret.setting, ref: secret.ref, label: secret.label || declared.label || secret.setting, required: declared.required === true };
      }),
      // Java Minecraft templates take acceptEula (written to eula.txt); the
      // Bedrock Docker template declares requiresEula. Either way the user
      // accepts at deploy time; a Blueprint never accepts on their behalf.
      requiresEula: template?.requiresEula || ((template?.configurationSchema || []).includes("acceptEula") ? "minecraft" : null),
      backup: service.backup || null,
      autoStart: service.autoStart === true,
      generatesSecrets: Boolean(template?.docker?.secrets?.length || template?.generatedSecrets?.length),
    };
  });
  const totalMemoryMb = services.reduce((sum, service) => sum + (service.memoryMb || 0), 0);
  const totalStorageGb = services.reduce((sum, service) => sum + (service.storageGb || 0), 0);
  return {
    services,
    totalMemoryMb,
    totalStorageGb,
    needsDocker: services.some((service) => service.runtime === "docker"),
    runtimes: [...new Set(services.map((service) => service.runtime))],
    ports: services.flatMap((service) => service.ports.map((port) => ({ port, service: service.key }))),
    secrets: services.flatMap((service) => service.secrets.map((secret) => ({ ...secret, service: service.key }))),
    eulas: [...new Set(services.map((service) => service.requiresEula).filter(Boolean))],
    platforms: ["linux", "windows"].filter((platform) => services.every((service) => service.platforms.includes(platform))),
  };
}

// The service entry for a Blueprint made from an existing server. Copies only
// what the model allows (template, ports, memory, Minecraft version); never
// paths, environment, credentials or identities.
function serviceFromInstance(instance = {}, catalog = null) {
  const templateId = typeof instance.templateId === "string" ? instance.templateId : "";
  const template = catalog?.get(templateId) || null;
  const compatibility = templateBlueprintCompatibility(template);
  if (!template || !compatibility.compatible) {
    throw blueprintError("BLUEPRINT_SERVER_NOT_SUPPORTED", template
      ? `${instance.displayName || instance.name || "This server"} can't become a Blueprint: ${compatibility.reason}.`
      : `${instance.displayName || instance.name || "This server"} wasn't installed from the Marketplace, so it can't become a Blueprint.`);
  }
  const key = String(templateId).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+/, "").replace(/-+$/g, "").slice(0, 32) || "server";
  const rawPorts = Array.isArray(instance.ports) ? instance.ports : (instance.port ? [instance.port] : []);
  const ports = rawPorts.map((port) => Number(typeof port === "object" ? port.port || port.hostPort : port)).filter((port) => Number.isInteger(port) && port >= LIMITS.minPort && port <= LIMITS.maxPort);
  const memoryMb = parseMemoryMb(instance.memory || instance.ram || "");
  const service = {
    key,
    name: String(instance.displayName || instance.name || template.displayName || templateId).replace(UNSAFE_TEXT, "").trim().slice(0, LIMITS.maxServiceNameLength) || template.displayName,
    templateId,
    autoStart: false,
  };
  const maxPorts = Array.isArray(template.defaultPorts) && template.defaultPorts.length ? template.defaultPorts.length : 1;
  if (ports.length) service.ports = [...new Set(ports)].slice(0, maxPorts);
  if (memoryMb) service.memory = memoryMb % 1024 === 0 ? `${memoryMb / 1024}G` : `${memoryMb}M`;
  const version = String(instance.version || instance.minecraftVersion || "").trim();
  if (template.category === "Minecraft" && MINECRAFT_VERSION_PATTERN.test(version)) service.minecraftVersion = version;
  for (const secret of Array.isArray(template.userSecrets) ? template.userSecrets : []) {
    service.secrets = service.secrets || [];
    service.secrets.push({ setting: secret.setting, ref: String(secret.setting).toLowerCase().replace(/_/g, "-").replace(/^[^a-z]+/, "") || "secret", label: secret.label });
  }
  return service;
}

function isSecretName(name) {
  return SECRET_NAME.test(String(name || ""));
}

function slugifyBlueprintId(value) {
  const slug = String(value || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return slug.length >= 3 ? slug : `blueprint-${slug || "new"}`;
}

module.exports = {
  BLUEPRINT_FORMAT,
  BLUEPRINT_FORMAT_VERSION,
  LIMITS,
  SOURCE_KINDS,
  INCOMPATIBLE_CONFIGURATION_FIELDS,
  exportBlueprint,
  isSecretName,
  normalizeBlueprint,
  orderServices,
  parseMemoryMb,
  serviceFromInstance,
  serviceInstanceId,
  slugifyBlueprintId,
  summarizeRequirements,
  templateBlueprintCompatibility,
  templatePlatforms,
  templateRuntime,
  uniqueServiceName,
  validateBlueprint,
};
