const { contextBridge, ipcRenderer } = require("electron");

function getBridgeByteLength(value) {
  if (typeof value !== "string" || !value) {
    return 0;
  }

  return Buffer.byteLength(value, "utf8");
}

function recordSshBridgeWrite(sessionId, value) {
  globalThis.__anxSshBridgeDiagnostics = {
    writeInvoked: true,
    byteLength: getBridgeByteLength(value),
    sessionPresent: Boolean(sessionId),
    updatedAt: new Date().toISOString(),
  };
}

function forwardPreloadError(operation, error) {
  ipcRenderer.send("diagnostics:log", { severity: "error", source: "preload", file: "desktop", operation, message: error?.message || String(error), context: { code: error?.code || null, stack: error?.stack || null } });
}
process.on("uncaughtException", (error) => forwardPreloadError("uncaught-exception", error));
process.on("unhandledRejection", (reason) => forwardPreloadError("unhandled-rejection", reason instanceof Error ? reason : new Error(String(reason))));

async function invokeAccount(channel, payload) {
  const result = payload === undefined
    ? await ipcRenderer.invoke(channel)
    : await ipcRenderer.invoke(channel, payload);

  if (result && result.ok === false && result.error) {
    const error = new Error(result.error.message || "AnxHost account request failed.");
    error.code = result.error.code || "ACCOUNT_REQUEST_FAILED";
    throw error;
  }

  return result;
}

async function invokeMarketplace(channel, payload) {
  const result = payload === undefined
    ? await ipcRenderer.invoke(channel)
    : await ipcRenderer.invoke(channel, payload);

  if (result && result.ok === false && result.error) {
    const details = result.error.details || {};
    const message = result.error.message || result.error.friendlyMessage || "Marketplace request failed.";
    // The rejection must be a plain object: contextBridge rebuilds Error
    // instances in the renderer world and drops custom properties such as
    // code/details, which broke the renderer's dependency auto-recovery path.
    throw {
      name: result.error.name || "MarketplaceRequestError",
      message,
      code: result.error.code || "MARKETPLACE_REQUEST_FAILED",
      details,
      friendlyMessage: result.error.friendlyMessage || message,
      suggestion: result.error.suggestion || details.suggestion || null,
      retryable: result.error.retryable === true,
      status: result.error.status?.code || null,
      provider: result.error.provider?.id || null,
      diagnostics: result.error.diagnostics || details.diagnostics || null,
      stack: result.error.stack || null,
    };
  }

  return result;
}

async function invokeAgentFeature(channel, payload) {
  const result = payload === undefined
    ? await ipcRenderer.invoke(channel)
    : await ipcRenderer.invoke(channel, payload);

  if (result && result.ok === false && result.error) {
    const error = new Error(result.error.message || "Agent request failed.");
    error.code = result.error.code || "AGENT_REQUEST_FAILED";
    error.details = result.error.details || {};
    throw error;
  }

  return result;
}

const windowApi = {
  minimize: () => ipcRenderer.send("window:minimize"),
  maximize: () => ipcRenderer.send("window:maximize"),
  restore: () => ipcRenderer.send("window:restore"),
  close: () => ipcRenderer.send("window:close"),
  isMaximized: () => ipcRenderer.invoke("window:isMaximized"),
  onMaximizedChanged: (callback) => {
    const handler = (_, isMaximized) => callback(Boolean(isMaximized));
    ipcRenderer.on("window:maximized-changed", handler);
    return () => ipcRenderer.removeListener("window:maximized-changed", handler);
  },
};

const desktopApi = {
  app: {
    getRuntimeInfo: () => ipcRenderer.invoke("app:getRuntimeInfo"),
  },
  diagnostics: {
    log: (payload = {}) => ipcRenderer.invoke("diagnostics:log", payload),
    capture: (payload = {}) => ipcRenderer.invoke("diagnostics:capture", payload),
    read: (payload = {}) => ipcRenderer.invoke("diagnostics:read", payload),
    openFolder: () => ipcRenderer.invoke("diagnostics:openFolder"),
    copySummary: () => ipcRenderer.invoke("diagnostics:copySummary"),
    exportBundle: () => ipcRenderer.invoke("diagnostics:export"),
  },
  agentControl: {
    list: (payload = {}) => ipcRenderer.invoke("agentControl:list", payload),
    status: (payload = {}) => ipcRenderer.invoke("agentControl:status", payload),
    diagnostics: () => ipcRenderer.invoke("agentControl:diagnostics"),
    createUiBootstrapCode: () => ipcRenderer.invoke("agentControl:createUiBootstrapCode"),
    remoteDiagnostics: (nodeId) => ipcRenderer.invoke("agentControl:remoteDiagnostics", { nodeId }),
    getConfig: () => ipcRenderer.invoke("agentControl:getConfig"),
    saveConfig: (payload = {}) => ipcRenderer.invoke("agentControl:saveConfig", payload),
    restoreConfig: () => ipcRenderer.invoke("agentControl:restoreConfig"),
    resetConfig: () => ipcRenderer.invoke("agentControl:resetConfig"),
    start: () => ipcRenderer.invoke("agentControl:start"),
    installLocalAgent: (payload = {}) => ipcRenderer.invoke("agentControl:installLocalAgent", payload),
    stopOldLocalAgentAndRepair: (payload = {}) => ipcRenderer.invoke("agentControl:stopOldLocalAgentAndRepair", payload),
    pairLocalAgent: (payload = {}) => ipcRenderer.invoke("agentControl:pairLocalAgent", payload),
    startPairingSession: (payload = {}) => ipcRenderer.invoke("agentControl:startPairingSession", payload),
    updateLocalAgent: (payload = {}) => ipcRenderer.invoke("agentControl:updateLocalAgent", payload),
    stop: () => ipcRenderer.invoke("agentControl:stop"),
    restart: () => ipcRenderer.invoke("agentControl:restart"),
    forceRestart: () => ipcRenderer.invoke("agentControl:forceRestart"),
    installService: () => ipcRenderer.invoke("agentControl:installService"),
    restoreHelper: () => ipcRenderer.invoke("agentControl:restoreHelper"),
    uninstallService: () => ipcRenderer.invoke("agentControl:uninstallService"),
    enableAutoStart: () => ipcRenderer.invoke("agentControl:enableAutoStart"),
    disableAutoStart: () => ipcRenderer.invoke("agentControl:disableAutoStart"),
    openLogs: () => ipcRenderer.invoke("agentControl:openLogs"),
    openDataFolder: () => ipcRenderer.invoke("agentControl:openDataFolder"),
  },
  updates: {
    getState: () => ipcRenderer.invoke("updates:getState"),
    check: (options = {}) => ipcRenderer.invoke("updates:check", options),
    download: () => ipcRenderer.invoke("updates:download"),
    cancelDownload: () => ipcRenderer.invoke("updates:cancel-download"),
    history: () => ipcRenderer.invoke("updates:history"),
    install: () => ipcRenderer.invoke("updates:install"),
    skip: (version) => ipcRenderer.invoke("updates:skip", { version }),
    openDownloaded: () => ipcRenderer.invoke("updates:open-downloaded"),
    openDownload: () => ipcRenderer.invoke("updates:open-download"),
    openRelease: () => ipcRenderer.invoke("updates:open-release"),
    onStatus: (callback) => {
      const handler = (_, payload) => callback(payload);
      ipcRenderer.on("updates:status", handler);
      return () => ipcRenderer.removeListener("updates:status", handler);
    },
  },
  developerUpdates: {
    getState: () => ipcRenderer.invoke("developerUpdates:getState"),
    check: (options = {}) => ipcRenderer.invoke("developerUpdates:check", options),
    update: () => ipcRenderer.invoke("developerUpdates:update"),
    restart: () => ipcRenderer.invoke("developerUpdates:restart"),
    openChanges: () => ipcRenderer.invoke("developerUpdates:openChanges"),
  },
  maintenance: {
    scan: () => ipcRenderer.invoke("maintenance:scan"),
    clear: (categoryIds = []) => ipcRenderer.invoke("maintenance:clear", { categoryIds }),
  },
  account: {
    getStatus: () => invokeAccount("account:getStatus"),
    restore: () => invokeAccount("account:restore"),
    startDeviceLogin: () => invokeAccount("account:startDeviceLogin"),
    loginWithPassword: (payload = {}) => invokeAccount("account:loginWithPassword", payload),
    checkDeviceLogin: () => invokeAccount("account:checkDeviceLogin"),
    cancelDeviceLogin: () => invokeAccount("account:cancelDeviceLogin"),
    refresh: () => invokeAccount("account:refresh"),
    openPage: () => invokeAccount("account:openPage"),
    listDevices: () => invokeAccount("account:listDevices"),
    revokeCurrentDevice: () => invokeAccount("account:revokeCurrentDevice"),
    logout: () => invokeAccount("account:logout"),
  },
  window: windowApi,
  system: {
    getSnapshot: (payload = {}) => invokeAgentFeature("system:getSnapshot", payload),
    networkCheck: (payload = {}) => invokeAgentFeature("system:networkCheck", payload),
  },
  amp: {
    getSnapshot: (payload = {}) => invokeAgentFeature("amp:getSnapshot", payload),
  },
  playit: {
    getSnapshot: (payload = {}) => ipcRenderer.invoke("playit:getSnapshot", payload),
  },
  // Build 219 Blueprints (src/ipc/blueprintsIpc.js). Import and export open
  // the file dialogs in the main process; no path crosses this bridge.
  blueprints: {
    list: () => ipcRenderer.invoke("blueprints:list", {}),
    get: (id) => ipcRenderer.invoke("blueprints:get", { id }),
    plan: (payload = {}) => ipcRenderer.invoke("blueprints:plan", payload),
    save: (blueprint) => ipcRenderer.invoke("blueprints:save", { blueprint }),
    duplicate: (id, name) => ipcRenderer.invoke("blueprints:duplicate", { id, name }),
    rename: (id, name) => ipcRenderer.invoke("blueprints:rename", { id, name }),
    delete: (id) => ipcRenderer.invoke("blueprints:delete", { id }),
    import: () => ipcRenderer.invoke("blueprints:import", {}),
    export: (id) => ipcRenderer.invoke("blueprints:export", { id }),
    createFromServers: (payload = {}) => ipcRenderer.invoke("blueprints:createFromServers", payload),
    deploy: (payload = {}) => ipcRenderer.invoke("blueprints:deploy", payload),
    listDeployments: () => ipcRenderer.invoke("blueprints:listDeployments", {}),
    getDeployment: (deploymentId) => ipcRenderer.invoke("blueprints:getDeployment", { deploymentId }),
    retryDeployment: (payload = {}) => ipcRenderer.invoke("blueprints:retryDeployment", payload),
    cancelDeployment: (deploymentId) => ipcRenderer.invoke("blueprints:cancelDeployment", { deploymentId }),
    removeDeployment: (payload = {}) => ipcRenderer.invoke("blueprints:removeDeployment", payload),
    takeCredentials: (deploymentId) => ipcRenderer.invoke("blueprints:takeCredentials", { deploymentId }),
  },
  // AnxNet (Phase 6): this computer's private network and server sharing.
  anxnet: {
    status: () => ipcRenderer.invoke("anxnet:status", {}),
    createNetwork: (payload = {}) => ipcRenderer.invoke("anxnet:createNetwork", payload),
    joinNetwork: (payload = {}) => ipcRenderer.invoke("anxnet:joinNetwork", payload),
    leaveNetwork: () => ipcRenderer.invoke("anxnet:leaveNetwork", {}),
    renameNetwork: (name) => ipcRenderer.invoke("anxnet:renameNetwork", { name }),
    createInvite: (payload = {}) => ipcRenderer.invoke("anxnet:createInvite", payload),
    revokeInvite: (inviteId) => ipcRenderer.invoke("anxnet:revokeInvite", { inviteId }),
    approveDevice: (deviceId) => ipcRenderer.invoke("anxnet:approveDevice", { deviceId }),
    rejectDevice: (deviceId) => ipcRenderer.invoke("anxnet:rejectDevice", { deviceId }),
    revokeDevice: (deviceId) => ipcRenderer.invoke("anxnet:revokeDevice", { deviceId }),
    renameDevice: (deviceId, name) => ipcRenderer.invoke("anxnet:renameDevice", { deviceId, name }),
    setEdges: (payload = {}) => ipcRenderer.invoke("anxnet:setEdges", payload),
    setDirectInbound: (enabled) => ipcRenderer.invoke("anxnet:setDirectInbound", { enabled }),
    setKeepRunning: (enabled) => ipcRenderer.invoke("anxnet:setKeepRunning", { enabled }),
    dnsStatus: () => ipcRenderer.invoke("anxnet:dnsStatus", {}),
    dnsEnable: () => ipcRenderer.invoke("anxnet:dnsEnable", {}),
    dnsDisable: () => ipcRenderer.invoke("anxnet:dnsDisable", {}),
    shareService: (payload = {}) => ipcRenderer.invoke("anxnet:shareService", payload),
    unshareService: (serviceId) => ipcRenderer.invoke("anxnet:unshareService", { serviceId }),
    publishService: (serviceId, payload = {}) => ipcRenderer.invoke("anxnet:publishService", { ...payload, serviceId }),
    unpublishService: (serviceId) => ipcRenderer.invoke("anxnet:unpublishService", { serviceId }),
    testPeer: (deviceId) => ipcRenderer.invoke("anxnet:testPeer", { deviceId }),
    agentStatus: (nodeId) => ipcRenderer.invoke("anxnet:agentStatus", { nodeId }),
    addComputer: (nodeId) => ipcRenderer.invoke("anxnet:addComputer", { nodeId }),
    removeComputer: (nodeId) => ipcRenderer.invoke("anxnet:removeComputer", { nodeId }),
    agentShare: (payload = {}) => ipcRenderer.invoke("anxnet:agentShare", payload),
    agentUnshare: (nodeId, serviceId) => ipcRenderer.invoke("anxnet:agentUnshare", { nodeId, serviceId }),
  },
  // Phone access (Phase 7): the LAN gateway for the AnxOS phone app.
  mobile: {
    status: () => ipcRenderer.invoke("mobile:status", {}),
    enable: () => ipcRenderer.invoke("mobile:enable", {}),
    disable: () => ipcRenderer.invoke("mobile:disable", {}),
    createPairing: (role) => ipcRenderer.invoke("mobile:createPairing", { role }),
    cancelPairings: () => ipcRenderer.invoke("mobile:cancelPairings", {}),
    revokeDevice: (deviceId) => ipcRenderer.invoke("mobile:revokeDevice", { deviceId }),
    revokeAll: () => ipcRenderer.invoke("mobile:revokeAll", {}),
    saveCaCertificate: () => ipcRenderer.invoke("mobile:saveCaCertificate", {}),
    onChanged: (callback) => {
      const handler = () => callback();
      ipcRenderer.on("mobile:changed", handler);
      return () => ipcRenderer.removeListener("mobile:changed", handler);
    },
  },
  networkInventory: {
    get: (payload = {}) => ipcRenderer.invoke("networkInventory:get", payload),
  },
  webhookAlerts: {
    get: (payload = {}) => ipcRenderer.invoke("webhookAlerts:get", payload),
    save: (payload = {}) => ipcRenderer.invoke("webhookAlerts:save", payload),
    test: (payload = {}) => ipcRenderer.invoke("webhookAlerts:test", payload),
  },
  infrastructureInventory: {
    get: () => ipcRenderer.invoke("infrastructureInventory:get"),
    refresh: (payload = {}) => ipcRenderer.invoke("infrastructureInventory:refresh", payload),
    functional: () => ipcRenderer.invoke("infrastructureInventory:functional"),
    checkFunction: (resourceKey) => ipcRenderer.invoke("infrastructureInventory:checkFunction", { resourceKey }),
  },
  publicAccess: {
    getSnapshot: (payload = {}) => ipcRenderer.invoke("publicAccess:getSnapshot", payload),
    listServices: (payload = {}) => ipcRenderer.invoke("publicAccess:listServices", payload),
    getPlayitStatus: (payload = {}) => ipcRenderer.invoke("publicAccess:getPlayitStatus", payload),
    getPlayitLogs: (payload = {}) => ipcRenderer.invoke("publicAccess:getPlayitLogs", payload),
    listPlayitTunnels: (payload = {}) => ipcRenderer.invoke("publicAccess:listPlayitTunnels", payload),
    controlPlayit: (payload = {}) => ipcRenderer.invoke("publicAccess:controlPlayit", payload),
    getPlayitAccount: (payload = {}) => ipcRenderer.invoke("publicAccess:getPlayitAccount", payload),
    startPlayitLink: (payload = {}) => ipcRenderer.invoke("publicAccess:startPlayitLink", payload),
    getPlayitLink: (payload = {}) => ipcRenderer.invoke("publicAccess:getPlayitLink", payload),
    openPlayitLink: (payload = {}) => ipcRenderer.invoke("publicAccess:openPlayitLink", payload),
    cancelPlayitLink: (payload = {}) => ipcRenderer.invoke("publicAccess:cancelPlayitLink", payload),
    openPlayitManage: (payload = {}) => ipcRenderer.invoke("publicAccess:openPlayitManage", payload),
    openPlayitDownload: (payload = {}) => ipcRenderer.invoke("publicAccess:openPlayitDownload", payload),
    createService: (payload = {}) => ipcRenderer.invoke("publicAccess:createService", payload),
    deleteService: (payload = {}) => ipcRenderer.invoke("publicAccess:deleteService", payload),
    createFirewallRule: (payload = {}) => ipcRenderer.invoke("publicAccess:createFirewallRule", payload),
    previewFirewallRule: (payload = {}) => ipcRenderer.invoke("publicAccess:previewFirewallRule", payload),
    applyFirewallRule: (payload = {}) => ipcRenderer.invoke("publicAccess:applyFirewallRule", payload),
    listFirewallRules: (payload = {}) => ipcRenderer.invoke("publicAccess:listFirewallRules", payload),
    deleteFirewallRule: (payload = {}) => ipcRenderer.invoke("publicAccess:deleteFirewallRule", payload),
    getReverseProxy: (payload = {}) => ipcRenderer.invoke("publicAccess:getReverseProxy", payload),
    applyReverseProxyRoute: (payload = {}) => ipcRenderer.invoke("publicAccess:applyReverseProxyRoute", payload),
  },
  docker: {
    getSnapshot: (payload = {}) => invokeAgentFeature("docker:getSnapshot", payload),
    listContainers: (payload = {}) => invokeAgentFeature("docker:listContainers", payload),
    inspectContainer: (container, payload = {}) => ipcRenderer.invoke("docker:inspectContainer", { ...payload, container }),
    create: (payload = {}) => ipcRenderer.invoke("docker:create", payload),
    preflightContainer: (payload = {}) => ipcRenderer.invoke("docker:preflightContainer", payload),
    start: (container, payload = {}) => ipcRenderer.invoke("docker:start", { ...payload, container }),
    startContainer: (container, payload = {}) => ipcRenderer.invoke("docker:start", { ...payload, container }),
    stop: (container, payload = {}) => ipcRenderer.invoke("docker:stop", { ...payload, container }),
    stopContainer: (container, payload = {}) => ipcRenderer.invoke("docker:stop", { ...payload, container }),
    restart: (container, payload = {}) => ipcRenderer.invoke("docker:restart", { ...payload, container }),
    restartContainer: (container, payload = {}) => ipcRenderer.invoke("docker:restart", { ...payload, container }),
    updateService: (container, payload = {}) => ipcRenderer.invoke("docker:updateService", { ...payload, container }),
    pause: (container, payload = {}) => ipcRenderer.invoke("docker:pause", { ...payload, container }),
    unpause: (container, payload = {}) => ipcRenderer.invoke("docker:unpause", { ...payload, container }),
    kill: (container, payload = {}) => ipcRenderer.invoke("docker:kill", { ...payload, container }),
    rename: (container, name, payload = {}) => ipcRenderer.invoke("docker:rename", { ...payload, container, name }),
    delete: (container, payload = {}) => ipcRenderer.invoke("docker:delete", { ...payload, container }),
    removeContainer: (container, payload = {}) => ipcRenderer.invoke("docker:removeContainer", { ...payload, container }),
    listImages: (payload = {}) => invokeAgentFeature("docker:listImages", payload),
    removeImage: (image, payload = {}) => ipcRenderer.invoke("docker:removeImage", { ...payload, image }),
    pullImage: (image, payload = {}) => ipcRenderer.invoke("docker:pullImage", { ...payload, image }),
    inspectImage: (image, payload = {}) => ipcRenderer.invoke("docker:inspectImage", { ...payload, image }),
    pruneImages: (payload = {}) => ipcRenderer.invoke("docker:pruneImages", payload),
    listNetworks: (payload = {}) => invokeAgentFeature("docker:listNetworks", payload),
    inspectNetwork: (network, payload = {}) => ipcRenderer.invoke("docker:inspectNetwork", { ...payload, network }),
    createNetwork: (payload = {}) => ipcRenderer.invoke("docker:createNetwork", payload),
    removeNetwork: (network, payload = {}) => ipcRenderer.invoke("docker:removeNetwork", { ...payload, network }),
    connectNetwork: (network, container, payload = {}) => ipcRenderer.invoke("docker:connectNetwork", { ...payload, network, container }),
    disconnectNetwork: (network, container, payload = {}) => ipcRenderer.invoke("docker:disconnectNetwork", { ...payload, network, container }),
    pruneNetworks: (payload = {}) => ipcRenderer.invoke("docker:pruneNetworks", payload),
    listVolumes: (payload = {}) => invokeAgentFeature("docker:listVolumes", payload),
    inspectVolume: (volume, payload = {}) => ipcRenderer.invoke("docker:inspectVolume", { ...payload, volume }),
    removeVolume: (volume, payload = {}) => ipcRenderer.invoke("docker:removeVolume", { ...payload, volume }),
    pruneVolumes: (payload = {}) => ipcRenderer.invoke("docker:pruneVolumes", payload),
    getLogs: (container, payload = {}) => ipcRenderer.invoke("docker:getLogs", { ...payload, container }),
    getStats: (container, payload = {}) => ipcRenderer.invoke("docker:getStats", { ...payload, container }),
    exec: (container, payload = {}) => ipcRenderer.invoke("docker:exec", { ...payload, container }),
    listComposeProjects: (payload = {}) => ipcRenderer.invoke("docker:listComposeProjects", payload),
    compose: (action, payload = {}) => ipcRenderer.invoke("docker:compose", { ...payload, action }),
    getCleanupPreview: (payload = {}) => ipcRenderer.invoke("docker:getCleanupPreview", payload),
    cleanup: (kind, payload = {}) => ipcRenderer.invoke("docker:cleanup", { ...payload, kind }),
  },
  marketplace: {
    listTemplates: () => invokeMarketplace("marketplace:listTemplates"),
    getMinecraftVersions: (templateId) => invokeMarketplace("marketplace:getMinecraftVersions", { templateId }),
    searchProviderPacks: (payload = {}) => invokeMarketplace("marketplace:searchProviderPacks", payload),
    getProviderPackVersions: (payload = {}) => invokeMarketplace("marketplace:getProviderPackVersions", payload),
    getProviderPackDetails: (payload = {}) => invokeMarketplace("marketplace:getProviderPackDetails", payload),
    getImportSupport: () => invokeMarketplace("marketplace:getImportSupport"),
    getInstallPlan: (payload = {}) => invokeMarketplace("marketplace:getInstallPlan", payload),
    // V2-D catalog transfer (src/ipc/marketplaceIpc.js). Both are read-tier; the
    // transfer document is returned to the renderer / supplied by it, and the
    // renderer owns the save/open. exportCatalog takes the export options
    // ({ catalog?, userEntries?, entries?, now?, source? }); importCatalog takes
    // { document, existingEntries? } where document is the exported JSON string
    // or object.
    exportCatalog: (payload = {}) => invokeMarketplace("marketplace:exportCatalog", payload),
    importCatalog: (payload = {}) => invokeMarketplace("marketplace:importCatalog", payload),
    importCommunityTemplate: (payload = {}) => invokeMarketplace("marketplace:importCommunityTemplate", payload),
    installTemplate: (payload) => invokeMarketplace("marketplace:installTemplate", payload),
    chooseApplicationFile: (options = {}) => invokeMarketplace("marketplace:chooseApplicationFile", { kind: String(options?.kind || "java-application") }),
    installPack: (payload) => invokeMarketplace("marketplace:installPack", payload),
    updateSteamServer: (payload) => invokeMarketplace("marketplace:updateSteamServer", payload),
    openManualDownloadPage: (sessionId, payload = {}) => invokeMarketplace("marketplace:openManualDownloadPage", { ...payload, sessionId }),
    importManualDownloadFile: (sessionId, payload = {}) => invokeMarketplace("marketplace:importManualDownloadFile", { ...payload, sessionId }),
    resumeManualInstall: (sessionId, payload = {}) => invokeMarketplace("marketplace:resumeManualInstall", { ...payload, sessionId }),
    onInstallProgress: (callback) => {
      const handler = (_, payload) => callback(payload);
      ipcRenderer.on("marketplace:install-progress", handler);
      return () => ipcRenderer.removeListener("marketplace:install-progress", handler);
    },
    getDownloads: (payload = {}) => invokeMarketplace("marketplace:getDownloads", payload),
    cancelDownload: (downloadId, payload = {}) => invokeMarketplace("marketplace:cancelDownload", { ...payload, downloadId }),
    retryDownload: (downloadId, payload = {}) => invokeMarketplace("marketplace:retryDownload", { ...payload, downloadId }),
  },
  dependencies: {
    getCatalog: (payload = {}) => ipcRenderer.invoke("dependencies:getCatalog", payload),
    check: (payload = {}) => ipcRenderer.invoke("dependencies:check", payload),
    plan: (payload = {}) => ipcRenderer.invoke("dependencies:plan", payload),
    install: (payload = {}) => ipcRenderer.invoke("dependencies:install", payload),
    // V2-I dependency provenance / advisory report for THIS application tree
    // (src/services/dependencyService.js). Distinct from getCatalog above,
    // which returns the selected node's host dependency catalog.
    getProvenanceReport: (payload = {}) => ipcRenderer.invoke("dependencies:getProvenanceReport", payload),
  },
  instances: {
    list: (payload = {}) => invokeAgentFeature("instances:list", payload),
    listAcrossComputers: () => ipcRenderer.invoke("instances:listAcrossComputers"),
    fleetAction: (action, targets, options = {}) => ipcRenderer.invoke("instances:fleetAction", { action, targets, confirm: options.confirm === true }),
    create: (payload) => ipcRenderer.invoke("instances:create", payload),
    update: (instanceId, config, options = {}) => ipcRenderer.invoke("instances:update", { ...options, instanceId, config }),
    rename: (instanceId, displayName, options = {}) => ipcRenderer.invoke("instances:rename", { ...options, instanceId, displayName }),
    duplicate: (instanceId, config = {}, options = {}) => ipcRenderer.invoke("instances:duplicate", { ...options, instanceId, config }),
    openFolder: (instanceId, options = {}) => ipcRenderer.invoke("instances:openFolder", { ...options, instanceId }),
    getStatus: (instanceId, options = {}) => invokeAgentFeature("instances:getStatus", { ...options, instanceId }),
    getMetrics: (instanceId, options = {}) => invokeAgentFeature("instances:getMetrics", { ...options, instanceId }),
    getLogs: (instanceId, options = {}) => invokeAgentFeature("instances:getLogs", { instanceId, ...options }),
    clearLogs: (instanceId, options = {}) => ipcRenderer.invoke("instances:clearLogs", { instanceId, ...options }),
    sendCommand: (instanceId, command, options = {}) => ipcRenderer.invoke("instances:sendCommand", { ...options, instanceId, command }),
    signIn: (instanceId, options = {}) => ipcRenderer.invoke("instances:signIn", { ...options, instanceId }),
    selectSignInProfile: (instanceId, profileNumber, options = {}) => ipcRenderer.invoke("instances:selectSignInProfile", { ...options, instanceId, profileNumber }),
    start: (instanceId, payload = {}) => ipcRenderer.invoke("instances:start", { ...payload, instanceId }),
    stop: (instanceId, payload = {}) => ipcRenderer.invoke("instances:stop", { ...payload, instanceId }),
    restart: (instanceId, payload = {}) => ipcRenderer.invoke("instances:restart", { ...payload, instanceId }),
    repairNeoForgeRuntime: (instanceId, payload = {}) => ipcRenderer.invoke("instances:repairNeoForgeRuntime", { ...payload, instanceId }),
    forceKill: (instanceId, payload = {}) => ipcRenderer.invoke("instances:forceKill", { ...payload, instanceId }),
    delete: (instanceId, payload = {}) => ipcRenderer.invoke("instances:delete", { ...payload, instanceId }),
    forget: (instanceId, payload = {}) => ipcRenderer.invoke("instances:forget", { ...payload, instanceId }),
    listFiles: (instanceId, path = ".", options = {}) => ipcRenderer.invoke("instances:listFiles", { ...options, instanceId, path }),
    readFile: (instanceId, path, options = {}) => ipcRenderer.invoke("instances:readFile", { ...options, instanceId, path }),
    writeFile: (instanceId, path, content, options = {}) => ipcRenderer.invoke("instances:writeFile", { instanceId, path, content, ...options }),
    deleteFile: (instanceId, path, options = {}) => ipcRenderer.invoke("instances:deleteFile", { ...options, instanceId, path }),
    createFolder: (instanceId, path, options = {}) => ipcRenderer.invoke("instances:createFolder", { ...options, instanceId, path }),
    renameFile: (instanceId, oldPath, newPath, options = {}) => ipcRenderer.invoke("instances:renameFile", { ...options, instanceId, oldPath, newPath }),
    getGameServerConfig: (instanceId, options = {}) => ipcRenderer.invoke("instances:getGameServerConfig", { ...options, instanceId }),
    saveGameServerConfig: (instanceId, payload = {}, options = {}) => ipcRenderer.invoke("instances:saveGameServerConfig", { ...options, ...payload, instanceId }),
    getMinecraftProperties: (instanceId, options = {}) => ipcRenderer.invoke("instances:getMinecraftProperties", { ...options, instanceId }),
    saveMinecraftProperties: (instanceId, properties, options = {}) => ipcRenderer.invoke("instances:saveMinecraftProperties", { ...options, instanceId, properties }),
    getPlayers: (instanceId, options = {}) => ipcRenderer.invoke("instances:getPlayers", { ...options, instanceId }),
    getFiveMReadiness: (instanceId, options = {}) => ipcRenderer.invoke("instances:getFiveMReadiness", { ...options, instanceId }),
    checkSteamUpdate: (instanceId, options = {}) => ipcRenderer.invoke("instances:checkSteamUpdate", { ...options, instanceId }),
    mods: {
      list: (instanceId, options = {}) => ipcRenderer.invoke("instances:mods:list", { ...options, instanceId }),
      search: (instanceId, query, options = {}) => ipcRenderer.invoke("instances:mods:search", { ...options, instanceId, query }),
      plan: (instanceId, projectId, options = {}) => ipcRenderer.invoke("instances:mods:plan", { ...options, instanceId, projectId }),
      updateAll: (instanceId, options = {}) => ipcRenderer.invoke("instances:mods:updateAll", { ...options, instanceId }),
      rollback: (instanceId, fileName, options = {}) => ipcRenderer.invoke("instances:mods:rollback", { ...options, instanceId, fileName }),
      importFile: (instanceId, fileName, contentBase64, options = {}) => ipcRenderer.invoke("instances:mods:import", { ...options, instanceId, fileName, contentBase64 }),
      checkUpdates: (instanceId, options = {}) => ipcRenderer.invoke("instances:mods:checkUpdates", { ...options, instanceId }),
      install: (instanceId, projectId, options = {}) => ipcRenderer.invoke("instances:mods:install", { ...options, instanceId, projectId }),
      setEnabled: (instanceId, fileName, enabled, options = {}) => ipcRenderer.invoke("instances:mods:setEnabled", { ...options, instanceId, fileName, enabled }),
      remove: (instanceId, fileName, enabled, options = {}) => ipcRenderer.invoke("instances:mods:remove", { ...options, instanceId, fileName, enabled }),
      update: (instanceId, fileName, options = {}) => ipcRenderer.invoke("instances:mods:update", { ...options, instanceId, fileName }),
    },
    checkServerUpdate: (instanceId, options = {}) => ipcRenderer.invoke("instances:checkServerUpdate", { ...options, instanceId }),
    getSteamUpdateProgress: (instanceId, options = {}) => ipcRenderer.invoke("instances:getSteamUpdateProgress", { ...options, instanceId }),
    setSteamBranch: (instanceId, branch, options = {}) => ipcRenderer.invoke("instances:setSteamBranch", { ...options, instanceId, branch }),
    saveFiveMLicenseKey: (instanceId, licenseKey, options = {}) => ipcRenderer.invoke("instances:saveFiveMLicenseKey", { ...options, instanceId, licenseKey }),
    serviceOverview: (instanceId, options = {}) => invokeAgentFeature("instances:serviceOverview", { ...options, instanceId }),
    serviceHistory: (instanceId, options = {}) => invokeAgentFeature("instances:serviceHistory", { ...options, instanceId }),
    serviceOperation: (instanceId, operationId, options = {}) => invokeAgentFeature("instances:serviceOperation", { ...options, instanceId, operationId }),
    safeRestartPreflight: (instanceId, options = {}) => invokeAgentFeature("instances:safeRestartPreflight", { ...options, instanceId }),
    safeRestart: (instanceId, payload = {}) => ipcRenderer.invoke("instances:safeRestart", { ...payload, instanceId }),
    listRestartSchedules: (instanceId, options = {}) => invokeAgentFeature("instances:listRestartSchedules", { ...options, instanceId }),
    createRestartSchedule: (instanceId, payload = {}, options = {}) => ipcRenderer.invoke("instances:createRestartSchedule", { ...options, ...payload, instanceId }),
    updateRestartSchedule: (instanceId, scheduleId, payload = {}, options = {}) => ipcRenderer.invoke("instances:updateRestartSchedule", { ...options, ...payload, instanceId, scheduleId }),
    deleteRestartSchedule: (instanceId, scheduleId, options = {}) => ipcRenderer.invoke("instances:deleteRestartSchedule", { ...options, instanceId, scheduleId }),
    evaluateRestartSchedules: (instanceId, options = {}) => ipcRenderer.invoke("instances:evaluateRestartSchedules", { ...options, instanceId }),
    // V2-A durable jobs: the read/cancel surface for this desktop's own job
    // records. The IPC reads the local job store, so the list is meaningful for
    // the application-host node only; payloads still carry the selected nodeId
    // for permission scoping. Payloads mirror src/ipc/instancesIpc.js exactly:
    //   list   -> { nodeId, limit?, type?, instanceId? }
    //   get    -> { nodeId, jobId }
    //   cancel -> { nodeId, jobId, instanceId?, reason? }
    jobs: {
      list: (payload = {}) => ipcRenderer.invoke("instances:jobs:list", payload),
      get: (jobId, options = {}) => ipcRenderer.invoke("instances:jobs:get", { ...options, jobId }),
      cancel: (jobId, payload = {}) => ipcRenderer.invoke("instances:jobs:cancel", { ...payload, jobId }),
    },
  },
  actions: {
    executeAction: (actionId, params = {}, options = {}) => ipcRenderer.invoke("action:execute", { actionId, params, ...options }),
  },
  backups: {
    list: (payload = {}) => invokeAgentFeature("backups:list", payload),
    create: (payload = {}) => ipcRenderer.invoke("backups:create", payload),
    restore: (payload = {}) => ipcRenderer.invoke("backups:restore", payload),
    verify: (backupId, payload = {}) => ipcRenderer.invoke("backups:verify", { ...payload, backupId }),
    delete: (backupId, payload = {}) => ipcRenderer.invoke("backups:delete", { ...payload, backupId }),
    download: (backupId, payload = {}) => ipcRenderer.invoke("backups:download", { ...payload, backupId }),
    import: (payload = {}) => ipcRenderer.invoke("backups:import", payload),
    listSchedules: (payload = {}) => invokeAgentFeature("backups:listSchedules", payload),
    saveSchedule: (payload = {}) => ipcRenderer.invoke("backups:saveSchedule", payload),
    deleteSchedule: (instanceId, payload = {}) => ipcRenderer.invoke("backups:deleteSchedule", { ...payload, instanceId }),
  },
  workload: {
    transferPreview: (payload = {}) => ipcRenderer.invoke("workload:transferPreview", payload),
    migrationPreflight: (payload = {}) => ipcRenderer.invoke("workload:migrationPreflight", payload),
    transfer: (payload = {}) => ipcRenderer.invoke("workload:transfer", payload),
    // V2-I workload trust levels (src/shared/workloadTrustPolicy.js). Both are
    // read-only projections evaluated in main: getTrustPolicy returns the tier
    // ladder; evaluateTrust returns the policy verdict for a representative
    // declaration. Neither persists a tier or grants anything.
    getTrustPolicy: (payload = {}) => ipcRenderer.invoke("workload:getTrustPolicy", payload),
    evaluateTrust: (payload = {}) => ipcRenderer.invoke("workload:evaluateTrust", payload),
  },
  nodes: {
    list: () => ipcRenderer.invoke("nodes:list"),
    restore: () => ipcRenderer.invoke("nodes:restore"),
    save: (payload = {}) => ipcRenderer.invoke("nodes:save", payload),
    pair: (payload = {}) => ipcRenderer.invoke("nodes:pair", payload),
    delete: (nodeId) => ipcRenderer.invoke("nodes:delete", { nodeId }),
    disconnect: (nodeId) => ipcRenderer.invoke("nodes:disconnect", { nodeId }),
    reconnect: (nodeId) => ipcRenderer.invoke("nodes:reconnect", { nodeId }),
    select: (nodeId) => ipcRenderer.invoke("nodes:select", { nodeId }),
    test: (nodeId) => ipcRenderer.invoke("nodes:test", { nodeId }),
    testConnection: (payload = {}) => ipcRenderer.invoke("nodes:testConnection", payload),
    health: (nodeId) => ipcRenderer.invoke("nodes:health", { nodeId }),
    healthAll: () => ipcRenderer.invoke("nodes:healthAll"),
    fleetSummary: () => ipcRenderer.invoke("nodes:fleetSummary"),
    fleetBatch: (payload = {}) => ipcRenderer.invoke("nodes:fleetBatch", payload),
    credentialStatus: (nodeId) => ipcRenderer.invoke("nodes:credentialStatus", { nodeId }),
    repairCredential: (payload = {}) => ipcRenderer.invoke("nodes:repairCredential", payload),
    generateToken: () => ipcRenderer.invoke("nodes:generateToken"),
    updateAgent: (nodeId) => ipcRenderer.invoke("nodes:updateAgent", { nodeId }),
    agentUpdateOverview: () => ipcRenderer.invoke("nodes:agentUpdateOverview"),
    updateAllAgents: () => ipcRenderer.invoke("nodes:updateAllAgents"),
    onAgentUpdateProgress: (callback) => {
      const handler = (_, payload) => callback(payload);
      ipcRenderer.on("nodes:agent-update-progress", handler);
      return () => ipcRenderer.removeListener("nodes:agent-update-progress", handler);
    },
    getAgentAutoUpdate: () => ipcRenderer.invoke("nodes:getAgentAutoUpdate"),
    setAgentAutoUpdate: (policy) => ipcRenderer.invoke("nodes:setAgentAutoUpdate", { policy }),
    controlAgent: (nodeId, action) => ipcRenderer.invoke("nodes:controlAgent", { nodeId, action }),
    verifyAgentControl: (nodeId) => ipcRenderer.invoke("nodes:verifyAgentControl", { nodeId }),
    tunnelStatus: () => ipcRenderer.invoke("nodes:tunnelStatus"),
    setTransport: (nodeId, transport) => ipcRenderer.invoke("nodes:setTransport", { nodeId, transport }),
    reconnectTunnel: (nodeId) => ipcRenderer.invoke("nodes:reconnectTunnel", { nodeId }),
    routeStatus: () => ipcRenderer.invoke("nodes:routeStatus"),
    suggestRoutes: (nodeId) => ipcRenderer.invoke("nodes:suggestRoutes", { nodeId }),
    setFallbackUrls: (nodeId, fallbackUrls) => ipcRenderer.invoke("nodes:setFallbackUrls", { nodeId, fallbackUrls }),
    createMobilePairing: (nodeId) => ipcRenderer.invoke("nodes:createMobilePairing", { nodeId }),
  },
  // V2-J Wave 1 alert surface (src/ipc/alertsIpc.js). Both channels are
  // local-owner gated in main; the plain invoke form matches the node-scoped
  // families, and main throws a typed IPC error rather than returning ok:false.
  alerts: {
    list: () => ipcRenderer.invoke("alerts:list"),
    acknowledge: (id) => ipcRenderer.invoke("alerts:acknowledge", { id }),
  },
  // V2-K endpoint registry / connectivity / provider surfaces
  // (src/ipc/networkIpc.js). The registry CRUD and the desktop-local reads use
  // the plain invoke form; the diagnostics run and provider sync/test channels
  // answer expected Agent failures with { ok: false, error }, so they use
  // invokeAgentFeature and surface a thrown typed error like the other
  // Agent-touching families.
  endpoints: {
    list: (payload = {}) => ipcRenderer.invoke("endpoints:list", payload),
    discover: (payload = {}) => ipcRenderer.invoke("endpoints:discover", payload),
    create: (payload = {}) => ipcRenderer.invoke("endpoints:create", payload),
    update: (id, payload = {}) => ipcRenderer.invoke("endpoints:update", { ...payload, id }),
    remove: (id, payload = {}) => ipcRenderer.invoke("endpoints:delete", { ...payload, id }),
    setEnabled: (id, enabled, payload = {}) => ipcRenderer.invoke("endpoints:setEnabled", { ...payload, id, enabled }),
    associate: (payload = {}) => ipcRenderer.invoke("endpoints:associate", payload),
    test: (payload = {}) => invokeAgentFeature("endpoints:test", payload),
  },
  connectivity: {
    getDiagnostics: (payload = {}) => ipcRenderer.invoke("connectivity:getDiagnostics", payload),
    runDiagnostics: (payload = {}) => invokeAgentFeature("connectivity:runDiagnostics", payload),
  },
  providers: {
    getStatus: (payload = {}) => invokeAgentFeature("providers:getStatus", payload),
    sync: (payload = {}) => invokeAgentFeature("providers:sync", payload),
  },
  // V2-K sampled telemetry (src/ipc/telemetryIpc.js): desktop-local store reads
  // and export use the plain invoke form; clear mutates the store and stays
  // Owner/Admin-gated in main.
  telemetry: {
    getSummary: (payload = {}) => ipcRenderer.invoke("telemetry:getSummary", payload),
    getSeries: (payload = {}) => ipcRenderer.invoke("telemetry:getSeries", payload),
    export: (payload = {}) => ipcRenderer.invoke("telemetry:export", payload),
    clear: () => ipcRenderer.invoke("telemetry:clear"),
  },
  // V2-K operational notification journal read (src/ipc/notificationsIpc.js).
  notifications: {
    list: (payload = {}) => ipcRenderer.invoke("notifications:list", payload),
  },
  // V2-K computer summary read (src/ipc/computersIpc.js). Desktop-local: the
  // handler defaults nodeId to the selected node / application host.
  computers: {
    getSummary: (payload = {}) => ipcRenderer.invoke("computers:getSummary", payload),
  },
  files: {
    listConnections: () => ipcRenderer.invoke("files:listConnections"),
    saveConnection: (payload = {}) => ipcRenderer.invoke("files:saveConnection", payload),
    deleteConnection: (storageId) => ipcRenderer.invoke("files:deleteConnection", { storageId }),
    setDefaultConnection: (storageId) => ipcRenderer.invoke("files:setDefaultConnection", { storageId }),
    testConnection: (payload = {}) => ipcRenderer.invoke("files:testConnection", payload),
    identity: (payload = {}) => ipcRenderer.invoke("files:identity", payload),
    list: (payload) => ipcRenderer.invoke("files:list", payload),
    disconnect: (profileId, storageId = null) => ipcRenderer.invoke("files:disconnect", { profileId, storageId }),
    cancelTransfer: (transferId) => ipcRenderer.invoke("files:cancelTransfer", { transferId }),
    readText: (payload) => ipcRenderer.invoke("files:readText", payload),
    writeText: (payload) => ipcRenderer.invoke("files:writeText", payload),
    mkdir: (payload) => ipcRenderer.invoke("files:mkdir", payload),
    rename: (payload) => ipcRenderer.invoke("files:rename", payload),
    copy: (payload) => ipcRenderer.invoke("files:copy", payload),
    newFile: (payload) => ipcRenderer.invoke("files:newFile", payload),
    delete: (payload) => ipcRenderer.invoke("files:delete", payload),
    upload: (payload) => ipcRenderer.invoke("files:upload", payload),
    uploadContent: (payload) => ipcRenderer.invoke("files:uploadContent", payload),
    download: (payload) => ipcRenderer.invoke("files:download", payload),
    onTransfer: (callback) => {
      const handler = (_, payload) => callback(payload);
      ipcRenderer.on("files:transfer", handler);
      return () => ipcRenderer.removeListener("files:transfer", handler);
    },
  },
  ssh: {
    listProfiles: () => ipcRenderer.invoke("ssh:listProfiles"),
    setUpKeyAuthentication: (profileId, payload = {}) => ipcRenderer.invoke("ssh:setUpKeyAuthentication", { profileId, password: payload.password, passphrase: payload.passphrase }),
    saveProfile: (payload) => ipcRenderer.invoke("ssh:saveProfile", payload),
    deleteProfile: (profileId) => ipcRenderer.invoke("ssh:deleteProfile", { profileId }),
    assignProfileToNode: (payload) => ipcRenderer.invoke("ssh:assignProfileToNode", payload),
    setProfileAgent: (payload) => ipcRenderer.invoke("ssh:setProfileAgent", payload),
    setProfileAgent: (payload) => ipcRenderer.invoke("ssh:setProfileAgent", payload),
    connect: (payload) => ipcRenderer.invoke("ssh:connect", payload),
    approveHostKey: (payload) => ipcRenderer.invoke("ssh:approveHostKey", payload),
    disconnect: (sessionId) => ipcRenderer.invoke("ssh:disconnect", { sessionId }),
    write: (sessionId, input) => {
      recordSshBridgeWrite(sessionId, input);
      return ipcRenderer.invoke("ssh:write", { sessionId, input });
    },
    resize: (sessionId, size = {}) => ipcRenderer.invoke("ssh:resize", { sessionId, ...size }),
    getSession: (sessionId) => ipcRenderer.invoke("ssh:getSession", { sessionId }),
    onData: (callback) => {
      const handler = (_, payload) => callback(payload);
      ipcRenderer.on("ssh:data", handler);
      return () => ipcRenderer.removeListener("ssh:data", handler);
    },
    onStatus: (callback) => {
      const handler = (_, payload) => callback(payload);
      ipcRenderer.on("ssh:status", handler);
      return () => ipcRenderer.removeListener("ssh:status", handler);
    },
  },
  // Phase X: optional assistant. Approval sends only the proposal id and its
  // digest; the main process holds the exact action.
  ai: {
    status: () => ipcRenderer.invoke("ai:status"),
    testProvider: () => ipcRenderer.invoke("ai:testProvider"),
    ask: (question, context = {}) => ipcRenderer.invoke("ai:ask", { question, context }),
    proposeRepair: (tool, target) => ipcRenderer.invoke("ai:proposeRepair", { tool, target }),
    approve: (proposalId, digest) => ipcRenderer.invoke("ai:approve", { proposalId, digest }),
    reject: (proposalId) => ipcRenderer.invoke("ai:reject", { proposalId }),
    cancel: () => ipcRenderer.invoke("ai:cancel"),
    history: () => ipcRenderer.invoke("ai:history"),
  },
  settings: {
    getPermissions: () => ipcRenderer.invoke("settings:getPermissions"),
    getPreferences: () => ipcRenderer.invoke("settings:getPreferences"),
    savePreferences: (settings = {}) => ipcRenderer.invoke("settings:savePreferences", { settings }),
    resetPreferences: (category = null) => ipcRenderer.invoke("settings:resetPreferences", { category }),
    getAgentConfig: () => ipcRenderer.invoke("settings:getAgentConfig"),
    saveAgentConfig: (settings) => ipcRenderer.invoke("settings:saveAgentConfig", settings),
    testAgentConnection: (settings) => ipcRenderer.invoke("settings:testAgentConnection", settings),
    pairAgent: (payload = {}) => ipcRenderer.invoke("settings:pairAgent", payload),
    getMarketplaceConfig: () => ipcRenderer.invoke("settings:getMarketplaceConfig"),
    saveMarketplaceConfig: (settings) => ipcRenderer.invoke("settings:saveMarketplaceConfig", settings),
    testCurseForgeConnection: () => ipcRenderer.invoke("settings:testCurseForgeConnection"),
  },
  security: {
    getStatus: () => ipcRenderer.invoke("security:getStatus"),
    getDashboard: (payload = {}) => ipcRenderer.invoke("security:getDashboard", payload),
    setupAdmin: (payload) => ipcRenderer.invoke("security:setupAdmin", payload),
    login: (payload) => ipcRenderer.invoke("security:login", payload),
    logout: () => ipcRenderer.invoke("security:logout"),
    logoutAllSessions: () => ipcRenderer.invoke("security:logoutAllSessions"),
    rotateAgentToken: () => ipcRenderer.invoke("security:rotateAgentToken"),
    revokeSession: (sessionId) => ipcRenderer.invoke("security:revokeSession", { sessionId }),
    revokeOtherSessions: () => ipcRenderer.invoke("security:revokeOtherSessions"),
    removeTrustedDevice: (deviceId) => ipcRenderer.invoke("security:removeTrustedDevice", { deviceId }),
    renameTrustedDevice: (deviceId, name) => ipcRenderer.invoke("security:renameTrustedDevice", { deviceId, name }),
    updateSessionSettings: (payload = {}) => ipcRenderer.invoke("security:updateSessionSettings", payload),
    updateRemoteAccess: (payload = {}) => ipcRenderer.invoke("security:updateRemoteAccess", payload),
    disableRemoteAccess: () => ipcRenderer.invoke("security:disableRemoteAccess"),
    revokeAgentToken: () => ipcRenderer.invoke("security:revokeAgentToken"),
    generateReplacementAgentToken: () => ipcRenderer.invoke("security:generateReplacementAgentToken"),
    lockOwnerWorkspace: () => ipcRenderer.invoke("security:lockOwnerWorkspace"),
    onLocked: (callback) => {
      const handler = (_event, details) => callback(details);
      ipcRenderer.on("security:locked", handler);
      return () => ipcRenderer.removeListener("security:locked", handler);
    },
    emergencyAction: (payload = {}) => ipcRenderer.invoke("security:emergencyAction", payload),
    openAuditFolder: () => ipcRenderer.invoke("security:openAuditFolder"),
    // V2-I audit retention / access review / export (src/ipc/securityIpc.js).
    // Each is gated inside securityService by settings:write (audit-log); the
    // handler throws a typed IPC error rather than returning ok:false, so the
    // plain invoke form matches the rest of the security namespace.
    getAuditRetentionReport: (payload = {}) => ipcRenderer.invoke("security:getAuditRetentionReport", payload),
    getAuditAccessReview: (payload = {}) => ipcRenderer.invoke("security:getAuditAccessReview", payload),
    exportAuditWindow: (payload = {}) => ipcRenderer.invoke("security:exportAuditWindow", payload),
  },
  ownerWorkspace: {
    getStatus: () => ipcRenderer.invoke("ownerWorkspace:getStatus"),
    getWorkspace: () => ipcRenderer.invoke("ownerWorkspace:getWorkspace"),
    createPage: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:createPage", payload),
    updatePage: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:updatePage", payload),
    duplicatePage: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:duplicatePage", payload),
    deletePage: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:deletePage", payload),
    reorderPages: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:reorderPages", payload),
    selectPage: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:selectPage", payload),
    saveContent: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:saveContent", payload),
    getAnalytics: () => ipcRenderer.invoke("ownerWorkspace:getAnalytics"),
    getFlags: () => ipcRenderer.invoke("ownerWorkspace:getFlags"),
    setFlag: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:setFlag", payload),
    runApiRequest: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:runApiRequest", payload),
    clearApiHistory: () => ipcRenderer.invoke("ownerWorkspace:clearApiHistory"),
    getCommands: () => ipcRenderer.invoke("ownerWorkspace:getCommands"),
    runCommand: (payload = {}) => ipcRenderer.invoke("ownerWorkspace:runCommand", payload),
    readLogs: () => ipcRenderer.invoke("ownerWorkspace:readLogs"),
  },
};

contextBridge.exposeInMainWorld("anxWindow", windowApi);
contextBridge.exposeInMainWorld("anx", desktopApi);
contextBridge.exposeInMainWorld("anxhub", desktopApi);
contextBridge.exposeInMainWorld("anxos", desktopApi);
contextBridge.exposeInMainWorld("electronAPI", desktopApi);
