"use strict";

const fs = require("fs");
const { BrowserWindow, dialog, ipcMain } = require("electron");
const blueprints = require("../services/blueprintService");
const { audit, requirePermission } = require("../services/securityService");
const { createIpcError } = require("../shared/ipcError");
const { LIMITS } = require("../shared/blueprintModel");

// Build 219 Blueprints. Same tiers as the Marketplace they sit on: reading
// definitions, plans and deployment records is marketplace:read; anything
// that changes the library, deploys, cleans up or reveals generated
// credentials is the owner-only marketplace:install tier and is audited.
// Expected refusals (invalid Blueprint, blocked plan, missing approval...)
// come back as { ok: false, error } instead of being logged as failures.

const EXPECTED = /^BLUEPRINT_|^DEPLOYMENT_|^EULA_REQUIRED$|^SECRET_REQUIRED$|^DEPENDENCY_APPROVAL_REQUIRED$/;

function invoke(operation) {
  return Promise.resolve()
    .then(operation)
    .then((result) => (result && typeof result === "object" && "ok" in result ? result : { ok: true, ...result }))
    .catch((error) => {
      const code = String(error?.code || "");
      if (EXPECTED.test(code)) {
        return { ok: false, error: { code, message: error.message, details: error.details && typeof error.details === "object" ? error.details : {} } };
      }
      throw createIpcError(error, { code: "BLUEPRINT_REQUEST_FAILED", fallbackMessage: "The Blueprint request failed." });
    });
}

function text(value, max = 200) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function optionalNodeId(value) {
  return typeof value === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(value) ? value : null;
}

function read(channel, operation) {
  ipcMain.handle(channel, (_, payload = {}) => invoke(() => {
    requirePermission("marketplace:read", "blueprints");
    return operation(payload && typeof payload === "object" ? payload : {});
  }));
}

function write(channel, action, operation) {
  ipcMain.handle(channel, (event, payload = {}) => invoke(() => {
    const safePayload = payload && typeof payload === "object" ? payload : {};
    requirePermission("marketplace:install", text(safePayload.blueprintId || safePayload.deploymentId || safePayload.id, 120) || "blueprints");
    audit({ action, target: text(safePayload.blueprintId || safePayload.deploymentId || safePayload.id || "blueprints", 120) });
    return operation(safePayload, event);
  }));
}

// Approvals and secrets are copied field by field, so nothing else in the
// payload reaches the service.
function approvalsFrom(payload) {
  const approvals = payload.approvals && typeof payload.approvals === "object" ? payload.approvals : {};
  return { acknowledged: approvals.acknowledged === true, eula: approvals.eula === true, dependencies: approvals.dependencies === true };
}

function secretsFrom(payload) {
  const input = payload.secrets && typeof payload.secrets === "object" && !Array.isArray(payload.secrets) ? payload.secrets : {};
  const secrets = {};
  for (const [service, values] of Object.entries(input).slice(0, LIMITS.maxServices)) {
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(service) || !values || typeof values !== "object") continue;
    secrets[service] = {};
    for (const [setting, value] of Object.entries(values).slice(0, LIMITS.maxSecretsPerService)) {
      if (/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(setting) && typeof value === "string") secrets[service][setting] = value.slice(0, 4096);
    }
  }
  return secrets;
}

function registerBlueprintsIpc() {
  read("blueprints:list", () => blueprints.listBlueprints());
  read("blueprints:get", (payload) => ({ blueprint: blueprints.getBlueprint(text(payload.id, 80)) }));
  read("blueprints:plan", async (payload) => ({ plan: await blueprints.planDeployment({ blueprintId: text(payload.blueprintId, 80), nodeId: optionalNodeId(payload.nodeId), deploymentId: text(payload.deploymentId, 40) || null }) }));
  read("blueprints:listDeployments", () => blueprints.listDeployments());
  read("blueprints:getDeployment", (payload) => ({ deployment: blueprints.getDeployment(text(payload.deploymentId, 40)) }));
  // Export: the main process picks the file with the save dialog and writes
  // the sanitized document; the renderer never sends a path.
  read("blueprints:export", async (payload, event) => {
    const { fileName, text: content } = blueprints.exportBlueprintText(text(payload.id, 80));
    const owner = BrowserWindow.fromWebContents?.(event?.sender) || undefined;
    const choice = await dialog.showSaveDialog(owner, { title: "Export Blueprint", defaultPath: fileName, filters: [{ name: "AnxHost Blueprint", extensions: ["json"] }] });
    if (choice.canceled || !choice.filePath) return { canceled: true };
    fs.writeFileSync(choice.filePath, content, { encoding: "utf8", mode: 0o644 });
    return { exported: true, fileName: require("path").basename(choice.filePath) };
  });

  write("blueprints:save", "blueprints.save", (payload) => blueprints.saveBlueprint(payload.blueprint && typeof payload.blueprint === "object" ? payload.blueprint : {}).then((blueprint) => ({ blueprint })));
  write("blueprints:duplicate", "blueprints.duplicate", (payload) => blueprints.duplicateBlueprint(text(payload.id, 80), text(payload.name, LIMITS.maxNameLength) || null).then((blueprint) => ({ blueprint })));
  write("blueprints:rename", "blueprints.rename", (payload) => blueprints.renameBlueprint(text(payload.id, 80), text(payload.name, LIMITS.maxNameLength + 1)).then((blueprint) => ({ blueprint })));
  write("blueprints:delete", "blueprints.delete", (payload) => blueprints.deleteBlueprint(text(payload.id, 80)));
  write("blueprints:createFromServers", "blueprints.createFromServers", (payload) => blueprints.createBlueprintFromServers({
    nodeId: optionalNodeId(payload.nodeId),
    instanceIds: Array.isArray(payload.instanceIds) ? payload.instanceIds.slice(0, LIMITS.maxServices).map((id) => text(id, 80)) : [],
    name: text(payload.name, LIMITS.maxNameLength),
  }).then((blueprint) => ({ blueprint })));
  // Import: the main process opens the file (size-capped) and validates it.
  write("blueprints:import", "blueprints.import", async (_payload, event) => {
    const owner = BrowserWindow.fromWebContents?.(event?.sender) || undefined;
    const choice = await dialog.showOpenDialog(owner, { title: "Import Blueprint", properties: ["openFile"], filters: [{ name: "AnxHost Blueprint", extensions: ["json"] }] });
    if (choice.canceled || !choice.filePaths?.[0]) return { canceled: true };
    const filePath = choice.filePaths[0];
    const stats = fs.statSync(filePath);
    if (!stats.isFile() || stats.size > LIMITS.maxDocumentBytes) {
      const error = new Error(`A Blueprint file can be at most ${LIMITS.maxDocumentBytes / 1024} KB.`);
      error.code = "BLUEPRINT_TOO_LARGE";
      throw error;
    }
    return { blueprint: await blueprints.importBlueprintText(fs.readFileSync(filePath, "utf8")) };
  });
  write("blueprints:deploy", "blueprints.deploy", async (payload) => ({ deployment: await blueprints.deployBlueprint({ blueprintId: text(payload.blueprintId, 80), nodeId: optionalNodeId(payload.nodeId), approvals: approvalsFrom(payload), secrets: secretsFrom(payload) }) }));
  write("blueprints:retryDeployment", "blueprints.deployment.retry", async (payload) => ({ deployment: await blueprints.retryDeployment({ deploymentId: text(payload.deploymentId, 40), approvals: approvalsFrom(payload), secrets: secretsFrom(payload) }) }));
  write("blueprints:cancelDeployment", "blueprints.deployment.cancel", async (payload) => ({ deployment: await blueprints.cancelDeployment(text(payload.deploymentId, 40)) }));
  write("blueprints:removeDeployment", "blueprints.deployment.remove", (payload) => blueprints.removeDeployment({ deploymentId: text(payload.deploymentId, 40), removeCreated: payload.removeCreated === true }));
  write("blueprints:takeCredentials", "blueprints.deployment.credentials", (payload) => blueprints.takeDeploymentCredentials(text(payload.deploymentId, 40)));

  // A deployment that was running when the app stopped is marked interrupted.
  Promise.resolve().then(() => blueprints.recoverDeployments()).catch(() => {});
}

module.exports = { registerBlueprintsIpc };
