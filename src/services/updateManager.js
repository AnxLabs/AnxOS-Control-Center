const { EventEmitter } = require("events");
const { app, autoUpdater, BrowserWindow, shell } = require("electron");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const https = require("https");
const os = require("os");
const path = require("path");
const { openExternalUrl } = require("./externalUrlService");
const { OFFICIAL_SITE_ORIGIN, PRIMARY_SITE_ORIGIN } = require("../shared/officialSite");
const { sanitize, sanitizeForDiagnostics } = require("../shared/redaction");
const { getReleaseInfo, normalizeChannel: normalizeReleaseChannel } = require("../shared/releaseConfig");
const { decideMigrationRecovery, verifyRecoveryPoint } = require("../shared/migrationRecoveryPolicy");
const { verifyInstallerSignature } = require("../shared/installerSignature");
const { LEGACY_RELEASE_REPOSITORY, releaseRepositories, withRepositoryFallback } = require("../shared/releaseRepository");

// Build 219 (FI-UPD-03): the Releases repository by both names, new first;
// the legacy name is tried only after a 404 or no answer
// (src/shared/releaseRepository.js). ANXOS_UPDATE_REPOSITORY, when valid,
// is the only repository tried.
const UPDATE_REPOSITORY_OVERRIDE = normalizeUpdateRepository(process.env.ANXOS_UPDATE_REPOSITORY);
const UPDATE_REPOSITORIES = releaseRepositories(UPDATE_REPOSITORY_OVERRIDE);
// Release pages opened in the browser use the name that exists until the
// rename; GitHub redirects it afterwards.
const UPDATE_REPOSITORY = UPDATE_REPOSITORY_OVERRIDE || LEGACY_RELEASE_REPOSITORY;
const releasesUrlFor = (repository) => `https://api.github.com/repos/${repository}/releases?per_page=20`;
const latestReleaseUrlFor = (repository) => `https://api.github.com/repos/${repository}/releases/latest`;
const manifestUrlFor = (repository) => `https://github.com/${repository}/releases/latest/download/update-manifest.json`;
// 217-C: the primary website first, then the legacy one (which keeps serving
// config.js for every installed build).
const WEBSITE_CONFIG_URLS = [
  process.env.ANXOS_WEBSITE_CONFIG_URL,
  `${PRIMARY_SITE_ORIGIN}/config.js`,
  `${OFFICIAL_SITE_ORIGIN}/config.js`,
].filter(isProductionSafeMetadataUrl);
// Explicit manifest overrides; the Releases repository's manifest
// (/releases/latest/download/update-manifest.json, FI-UPD-04) follows them.
const UPDATE_MANIFEST_URLS = [
  process.env.ANXOS_UPDATE_MANIFEST_URL,
  process.env.ANXHUB_UPDATE_MANIFEST_URL,
].filter(isProductionSafeMetadataUrl);
const UPDATE_STATUS_CHANNEL = "updates:status";
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const UPDATE_STORE_SCHEMA_VERSION = 2;
// 218-F: the app's own update events, kept apart from updates.json so a
// history problem can never block an update (and older builds ignore it).
const UPDATE_HISTORY_FILENAME = "app-update-history.json";
const UPDATE_HISTORY_LIMIT = 100;
const UPDATE_HISTORY_EVENTS = new Set([
  "download-verified",
  "download-failed",
  "download-cancelled",
  "install-postponed",
  "installer-opened",
  "install-failed",
  "update-confirmed",
  "update-not-confirmed",
]);

// 218-F: a release that declares a channel is offered only to installs on
// that same channel (the channel names come from the shared release
// contract). Metadata without a channel keeps the earlier behaviour, so the
// paths Build 216 and 217 clients use keep working. Users are never moved
// between channels by an update check.
function resolveChannelMatch(declaredChannel, installedChannel) {
  const declared = String(declaredChannel || "").trim();
  const installed = normalizeReleaseChannel(installedChannel);
  if (!declared) return { matches: true, releaseChannel: null, installedChannel: installed };
  const releaseChannel = normalizeReleaseChannel(declared);
  return { matches: releaseChannel === installed, releaseChannel, installedChannel: installed };
}

function normalizeUpdateRepository(value) {
  const repository = String(value || "").trim();
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) ? repository : "";
}

function isLocalMetadataHostname(hostname) {
  const normalized = String(hostname || "").toLowerCase();
  return normalized === "localhost"
    || normalized === "127.0.0.1"
    || normalized === "::1"
    || /^10\./.test(normalized)
    || /^192\.168\./.test(normalized)
    || /^172\.(1[6-9]|2\d|3[0-1])\./.test(normalized);
}

function isProductionSafeMetadataUrl(value) {
  if (!value) return false;
  if (app?.isPackaged !== true) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !isLocalMetadataHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function normalizeVersion(value) {
  return String(value || "")
    .trim()
    .replace(/^v/i, "")
    .split(/[+-]/)[0];
}

function compareVersions(left, right) {
  const leftParts = normalizeVersion(left).split(".").map((part) => Number.parseInt(part, 10) || 0);
  const rightParts = normalizeVersion(right).split(".").map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < length; index += 1) {
    if ((leftParts[index] || 0) > (rightParts[index] || 0)) return 1;
    if ((leftParts[index] || 0) < (rightParts[index] || 0)) return -1;
  }
  return 0;
}

function normalizeBuild(value) {
  const build = Number.parseInt(value, 10);
  if (Number.isInteger(build) && build >= 0) return build;
  const parsed = String(value || "").match(/\bbuild[-_. ]?(\d+)\b/i)?.[1];
  if (parsed) return normalizeBuild(parsed);
  return null;
}

function extractReleaseBuild(...values) {
  for (const value of values) {
    const build = normalizeBuild(value);
    if (build !== null) return build;
  }
  return null;
}

function compareReleaseBuilds(left, right) {
  const versionCompare = compareVersions(left?.version, right?.version);
  if (versionCompare !== 0) return versionCompare;
  return (normalizeBuild(left?.build) || 0) - (normalizeBuild(right?.build) || 0);
}

function formatReleaseLabel(version, build, channel = "") {
  const parts = [];
  if (version) parts.push(`Version ${version}`);
  if (normalizeBuild(build) !== null) parts.push(`Build ${normalizeBuild(build)}`);
  if (channel) parts.push(channel);
  return parts.join(" ");
}

function sanitizeFileName(value) {
  return String(value || "AnxOS-Control-Center-update.exe").replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
}

function normalizeSha256(value) {
  const digest = String(value || "").trim();
  const prefixed = digest.match(/^sha256:([a-f0-9]{64})$/i);
  if (prefixed) return prefixed[1].toLowerCase();
  return /^[a-f0-9]{64}$/i.test(digest) ? digest.toLowerCase() : null;
}

function normalizeAssetPlatform(value) {
  const platform = String(value || "").trim().toLowerCase();
  if (platform === "windows" || platform === "win32") return "win32";
  if (platform === "linux") return "linux";
  if (platform === "macos" || platform === "mac" || platform === "darwin") return "darwin";
  return null;
}

function normalizeAssetArchitecture(value) {
  const architecture = String(value || "").trim().toLowerCase();
  if (architecture === "amd64" || architecture === "x86_64" || architecture === "x64") return "x64";
  if (architecture === "aarch64" || architecture === "arm64") return "arm64";
  return architecture || null;
}

function inferAssetPlatform(name) {
  const normalized = String(name || "").toLowerCase();
  if (normalized.endsWith(".exe")) return "win32";
  if (normalized.endsWith(".deb") || normalized.endsWith(".appimage")) return "linux";
  if (normalized.endsWith(".dmg")) return "darwin";
  return null;
}

function createDownloadPath(directory, fileName) {
  const extension = path.extname(fileName);
  const stem = path.basename(fileName, extension);
  for (let index = 0; index < 1000; index += 1) {
    const suffix = index === 0 ? "" : ` (${index})`;
    const candidate = path.join(directory, `${stem}${suffix}${extension}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  throw Object.assign(new Error("A unique update download filename could not be allocated."), { code: "UPDATE_DOWNLOAD_NAME_EXHAUSTED" });
}

function getUpdateDownloadDirectory() {
  return app?.getPath?.("downloads") || os.tmpdir();
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const digest = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => digest.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(digest.digest("hex")));
  });
}

async function verifyUpdateArtifact(filePath, asset = {}) {
  const expectedSha256 = normalizeSha256(asset.sha256);
  if (!expectedSha256) {
    throw Object.assign(new Error("Update metadata does not include a SHA-256 checksum."), { code: "UPDATE_CHECKSUM_REQUIRED" });
  }
  let stats;
  try {
    stats = await fs.promises.stat(filePath);
  } catch (error) {
    throw Object.assign(new Error("The downloaded update is no longer available."), { code: "UPDATE_ARTIFACT_MISSING", cause: error });
  }
  const expectedSize = Number(asset.size || 0);
  if (!stats.isFile() || (expectedSize > 0 && stats.size !== expectedSize)) {
    throw Object.assign(new Error("The downloaded update size no longer matches its release metadata."), { code: "UPDATE_ARTIFACT_SIZE_MISMATCH" });
  }
  if (await sha256File(filePath) !== expectedSha256) {
    throw Object.assign(new Error("The downloaded update checksum no longer matches its release metadata."), { code: "UPDATE_CHECKSUM_MISMATCH" });
  }
  return true;
}

function getRequestModule(url) {
  return String(url || "").startsWith("http://") ? http : https;
}

function resolveRedirectUrl(location, currentUrl) {
  try {
    return new URL(location, currentUrl).toString();
  } catch {
    return location;
  }
}

function isGitHubDownloadUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname === "github.com" || parsed.hostname.endsWith(".githubusercontent.com");
  } catch {
    return false;
  }
}

function isBlockedDownloadStatus(statusCode) {
  return statusCode === 401 || statusCode === 403 || statusCode === 404;
}

function safeLogUrl(value) {
  try {
    const parsed = new URL(value);
    parsed.username = "";
    parsed.password = "";
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return "[invalid-url]";
  }
}

function normalizeManifestAsset(asset) {
  const downloadUrl = asset?.browser_download_url || asset?.downloadUrl || asset?.url;
  if (!downloadUrl) return null;
  return {
    name: asset.name || path.basename(new URL(downloadUrl).pathname) || "AnxOS-Control-Center-update",
    size: Number(asset.size || 0),
    browser_download_url: downloadUrl,
    platform: normalizeAssetPlatform(asset.platform),
    architecture: normalizeAssetArchitecture(asset.architecture || asset.arch),
    sha256: normalizeSha256(asset.sha256 || asset.checksum || asset.digest),
  };
}

function hasSupportedUpdateAsset(release) {
  return Boolean(pickUpdateAsset(release));
}

function pickLatestPublishedRelease(releases, options = {}) {
  const allowPrerelease = Boolean(options.allowPrerelease);
  return (Array.isArray(releases) ? releases : [])
    .filter((release) => release && !release.draft && (allowPrerelease || !release.prerelease))
    .sort((left, right) => new Date(right.published_at || right.created_at || 0) - new Date(left.published_at || left.created_at || 0))
    .find(hasSupportedUpdateAsset) || null;
}

// ---------------------------------------------------------------------------
// Downgrade signalling.
//
// The update manifest's older `rollback` block asserted only that a rollback
// preserves user data, instances and backups. That is true and incomplete: the
// on-disk stores carry schema versions a downgraded build refuses to read, so a
// rollback can preserve data and still degrade functionality. These helpers read
// the manifest's data-schema contract and never let an unassessable or degraded
// downgrade present itself as safe.
// ---------------------------------------------------------------------------

const ROLLBACK_STATUSES = { SAFE: "SAFE", DEGRADED: "DEGRADED", UNKNOWN: "UNKNOWN" };
const ROLLBACK_STATUS_RANK = { SAFE: 0, UNKNOWN: 1, DEGRADED: 2 };

function normalizeRollbackStatus(value) {
  const candidate = String(value || "").trim().toUpperCase();
  return ROLLBACK_STATUSES[candidate] ? candidate : ROLLBACK_STATUSES.UNKNOWN;
}

function worstRollbackStatus(statuses) {
  let worst = ROLLBACK_STATUSES.SAFE;
  for (const status of statuses) {
    const normalized = normalizeRollbackStatus(status);
    if (ROLLBACK_STATUS_RANK[normalized] > ROLLBACK_STATUS_RANK[worst]) worst = normalized;
  }
  return worst;
}

// A manifest without the data-schema contract (any pre-change release) yields a
// guidance object whose contract is absent and whose status is UNKNOWN — never
// SAFE, because nothing in that manifest establishes downgrade safety.
function normalizeRollbackGuidance(rollback) {
  if (!rollback || typeof rollback !== "object" || Array.isArray(rollback)) return null;
  const dataSchema = rollback.dataSchemaRollback && typeof rollback.dataSchemaRollback === "object" && !Array.isArray(rollback.dataSchemaRollback)
    ? rollback.dataSchemaRollback
    : null;
  const stores = (Array.isArray(dataSchema?.stores) ? dataSchema.stores : [])
    .filter((store) => store && typeof store === "object" && typeof store.id === "string")
    .map((store) => ({
      id: store.id,
      component: typeof store.component === "string" ? store.component : null,
      label: typeof store.label === "string" ? store.label : null,
      schemaVersion: Number.isInteger(store.schemaVersion) ? store.schemaVersion : null,
      minimumBuild: Number.isInteger(store.minimumBuild) ? store.minimumBuild : null,
      downgradeStatus: normalizeRollbackStatus(store.downgradeStatus),
      downgradeEffect: typeof store.downgradeEffect === "string" ? store.downgradeEffect : "unknown",
      refusalCode: typeof store.refusalCode === "string" ? store.refusalCode : null,
    }));
  const contractPresent = rollback.preservationIsNotReadability === true && stores.length > 0;
  // Distrust a manifest that claims SAFE overall while a store it lists is
  // degraded: the reported status is the worse of the two.
  const dataSchemaStatus = contractPresent
    ? worstRollbackStatus([dataSchema?.summary?.status || ROLLBACK_STATUSES.UNKNOWN, ...stores.map((store) => store.downgradeStatus)])
    : ROLLBACK_STATUSES.UNKNOWN;
  return {
    contractPresent,
    preservesUserData: rollback.preservesUserData === true,
    preservesInstances: rollback.preservesInstances === true,
    preservesBackups: rollback.preservesBackups === true,
    preservationIsNotReadability: rollback.preservationIsNotReadability === true,
    inAppDowngradeSupported: rollback.applicationRollback?.inAppDowngradeSupported === true,
    dataSchemaDirection: typeof dataSchema?.direction === "string" ? dataSchema.direction : "unknown",
    dataSchemaStatus,
    declaredDataSchemaStatus: dataSchema?.summary?.status || null,
    stores,
  };
}

// Compares the RUNNING build against the stores the manifest says are
// schema-versioned. A running build below a store's minimum build means this
// installation is older than data already on disk (typically after an unsafe
// rollback), which must be warned about rather than passed over.
function evaluateRollbackGuidance(guidance, runningBuild) {
  const build = Number.isInteger(runningBuild) ? runningBuild : null;
  if (!guidance) {
    return {
      available: false,
      contractPresent: false,
      rollbackIsSafe: false,
      dataSchemaStatus: ROLLBACK_STATUSES.UNKNOWN,
      dataSchemaDirection: "unknown",
      readAllStoresFloorBuild: null,
      blockedStores: [],
      installedBuildVsDataSchema: "unknown",
      warning: "This update source publishes no data-schema rollback contract, so rolling back to an older build cannot be presented as safe.",
    };
  }

  const withMinimum = guidance.stores.filter((store) => Number.isInteger(store.minimumBuild));
  const blockedStores = build === null ? [] : withMinimum.filter((store) => build < store.minimumBuild);
  const installedBuildVsDataSchema = build === null || withMinimum.length === 0
    ? "unknown"
    : blockedStores.length
      ? "older"
      : "not-older";
  const readAllStoresFloorBuild = withMinimum.length
    ? Math.max(...withMinimum.map((store) => store.minimumBuild))
    : null;

  // Only an explicit contract that reports SAFE for every store AND a running
  // build at or above every store minimum may be called safe. Every other path,
  // including "nothing to compare", is false.
  const rollbackIsSafe = guidance.contractPresent
    && guidance.dataSchemaStatus === ROLLBACK_STATUSES.SAFE
    && installedBuildVsDataSchema === "not-older";

  let warning = null;
  if (!guidance.contractPresent) {
    warning = "This update manifest carries no data-schema rollback contract (only user-data preservation). Rolling back to an older build cannot be presented as safe on this manifest.";
  } else if (installedBuildVsDataSchema === "older") {
    warning = `The installed build (Build ${build}) is older than the data schema written by Build ${readAllStoresFloorBuild}: ${blockedStores.map((store) => store.label || store.id).join(", ")}. Data is preserved on disk but is not readable until the installation is upgraded back to a build that supports that schema.`;
  } else if (guidance.dataSchemaStatus === ROLLBACK_STATUSES.DEGRADED) {
    warning = "A rollback to an older build is reported DEGRADED by this update manifest: at least one store is preserved but unreadable by the older build.";
  }

  return {
    available: true,
    contractPresent: guidance.contractPresent,
    rollbackIsSafe,
    dataSchemaStatus: guidance.dataSchemaStatus,
    declaredDataSchemaStatus: guidance.declaredDataSchemaStatus,
    dataSchemaDirection: guidance.dataSchemaDirection,
    preservationOnly: !guidance.contractPresent && guidance.preservesUserData,
    readAllStoresFloorBuild,
    blockedStores: blockedStores.map((store) => ({
      id: store.id,
      label: store.label,
      minimumBuild: store.minimumBuild,
      refusalCode: store.refusalCode,
    })),
    installedBuildVsDataSchema,
    warning,
  };
}

function normalizeManifestRelease(manifest, sourceUrl) {
  const rawAssets = Array.isArray(manifest?.assets) ? manifest.assets : [];
  const latestVersion = normalizeVersion(manifest?.version || manifest?.tag_name || manifest?.name);
  const build = extractReleaseBuild(manifest?.build, manifest?.buildNumber, manifest?.tag_name, manifest?.name);
  const channel = manifest?.channel || "";
  const releaseLabel = manifest?.releaseLabel || formatReleaseLabel(latestVersion, build, channel);
  return {
    tag_name: latestVersion ? `v${latestVersion}` : null,
    name: manifest?.name || releaseLabel || (latestVersion ? `v${latestVersion}` : "AnxHost update"),
    version: latestVersion || null,
    build,
    channel,
    releaseLabel,
    body: manifest?.body || manifest?.notes || manifest?.releaseNotes || "",
    html_url: manifest?.html_url || manifest?.releaseUrl || sourceUrl,
    published_at: manifest?.published_at || manifest?.publishedAt || null,
    rollbackGuidance: normalizeRollbackGuidance(manifest?.rollback),
    assets: rawAssets.map(normalizeManifestAsset).filter(Boolean),
  };
}

function extractConfigString(configText, key) {
  const pattern = new RegExp(`${key}\\s*:\\s*["']([^"']+)["']`);
  return configText.match(pattern)?.[1] || "";
}

function parseWebsiteConfigRelease(configText, sourceUrl) {
  const latestVersion = normalizeVersion(extractConfigString(configText, "latestVersion") || extractConfigString(configText, "releaseTag"));
  if (!latestVersion) return null;

  const releaseUrl = extractConfigString(configText, "releaseUrl") || `${sourceUrl.replace(/\/[^/]*$/, "")}/release-notes.html`;
  const releaseDate = extractConfigString(configText, "releaseDate") || null;
  const build = normalizeBuild(extractConfigString(configText, "build") || extractConfigString(configText, "buildNumber"));
  const channel = extractConfigString(configText, "channel");
  const releaseLabel = extractConfigString(configText, "releaseLabel") || formatReleaseLabel(latestVersion, build, channel);
  const assetMatches = [...String(configText || "").matchAll(/fileName\s*:\s*["']([^"']+)["'][\s\S]{0,300}?url\s*:\s*["']([^"']+)["']/g)];
  const assets = assetMatches.map((match) => ({
    name: match[1],
    size: 10 * 1024 * 1024,
    browser_download_url: match[2],
  }));

  return {
    tag_name: `v${latestVersion}`,
    name: releaseLabel || `v${latestVersion}`,
    version: latestVersion,
    build,
    channel,
    releaseLabel,
    body: "",
    html_url: releaseUrl,
    published_at: releaseDate,
    assets,
  };
}

function pickUpdateAsset(release) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const viableAssets = assets.filter((asset) => {
    const name = String(asset?.name || "").toLowerCase();
    const downloadUrl = String(asset?.browser_download_url || "");
    const size = Number(asset?.size || 0);
    const platform = normalizeAssetPlatform(asset?.platform) || inferAssetPlatform(name);
    const architecture = normalizeAssetArchitecture(asset?.architecture || asset?.arch);
    return downloadUrl
      && size > 5 * 1024 * 1024
      && platform === process.platform
      && (!architecture || architecture === process.arch)
      && (name.endsWith(".exe") || name.endsWith(".appimage") || name.endsWith(".deb") || name.endsWith(".dmg"));
  });
  const platformMatchers = process.platform === "win32"
    ? [/setup.*\.exe$/i, /installer.*\.exe$/i, /control-center-setup.*\.exe$/i, /portable.*\.exe$/i, /win.*\.exe$/i, /\.exe$/i]
    : process.platform === "linux"
      ? [/\.deb$/i, /\.appimage$/i]
      : [/\.dmg$/i, /\.zip$/i];
  for (const matcher of platformMatchers) {
    const match = viableAssets.find((asset) => matcher.test(asset.name || ""));
    if (match) return match;
  }
  return null;
}

class UpdateManager extends EventEmitter {
  constructor() {
    super();
    this.state = {
      status: "idle",
      latest: null,
      downloadedPath: null,
      downloadInFlight: false,
      checkInFlight: false,
      lastCheckedAt: null,
      error: null,
      progress: null,
    };
    this.logs = [];
    this.skippedVersions = new Set();
    this.pendingInstall = null;
    this.installInFlight = false;
    this.notifiedVersions = new Set();
    this.interval = null;
    this.storePath = "";
    this.historyPath = "";
    this.storeError = null;
    this.activeDownload = null;
    this.cancelRequested = false;
    this.activeRequests = new Set();
    this.installHandoff = null;
    this.pendingInstallerPath = null;
    this.closingForInstall = false;
  }

  // 217-E: main.js supplies how to find work that must finish first and how
  // to close the app. With a handoff configured, Install closes the app
  // through its normal shutdown and the installer is opened last
  // (completeInstallHandoff), instead of the installer forcing the app shut.
  configureInstallHandoff(handoff = {}) {
    if (typeof handoff.requestQuit !== "function") throw new Error("configureInstallHandoff needs requestQuit.");
    this.installHandoff = {
      findBlockingWork: typeof handoff.findBlockingWork === "function" ? handoff.findBlockingWork : async () => [],
      describeBlockingWork: typeof handoff.describeBlockingWork === "function" ? handoff.describeBlockingWork : () => "Work is still running on this PC.",
      requestQuit: handoff.requestQuit,
    };
  }

  initialize() {
    this.storePath = path.join(app.getPath("userData"), "config", "updates.json");
    this.historyPath = path.join(path.dirname(this.storePath), UPDATE_HISTORY_FILENAME);
    this.loadStore();
    this.reconcilePendingInstall();
    this.bindAutoUpdaterEvents();
    this.log("UpdateManager initialized.", { autoUpdaterAvailable: Boolean(autoUpdater) });
  }

  bindAutoUpdaterEvents() {
    if (!autoUpdater) return;
    autoUpdater.on("checking-for-update", () => this.log("autoUpdater checking-for-update."));
    autoUpdater.on("update-available", (info) => this.log("autoUpdater update-available.", info));
    autoUpdater.on("update-not-available", (info) => this.log("autoUpdater update-not-available.", info));
    autoUpdater.on("update-downloaded", (event, releaseNotes, releaseName) => this.log("autoUpdater update-downloaded.", { releaseName, releaseNotes: Boolean(releaseNotes) }));
    autoUpdater.on("error", (error) => this.log("autoUpdater error.", { message: error?.message || String(error) }, "error"));
  }

  start() {
    this.check({ silent: true, source: "startup" }).catch(() => {});
    this.interval = setInterval(() => {
      this.check({ silent: true, source: "periodic" }).catch(() => {});
    }, UPDATE_CHECK_INTERVAL_MS);
    this.interval.unref?.();
  }

  stop() {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    for (const request of this.activeRequests) request.destroy(Object.assign(new Error("Update request cancelled during shutdown."), { code: "UPDATE_CANCELLED" }));
    this.activeRequests.clear();
    this.activeDownload?.abort();
  }

  loadStore() {
    this.storeError = null;
    if (!fs.existsSync(this.storePath)) {
      this.skippedVersions = new Set();
      this.pendingInstall = null;
      return;
    }
    let store;
    try {
      store = JSON.parse(fs.readFileSync(this.storePath, "utf8"));
    } catch (error) {
      const backupPath = `${this.storePath}.corrupt-${Date.now()}`;
      try { fs.copyFileSync(this.storePath, backupPath, fs.constants.COPYFILE_EXCL); } catch {}
      this.skippedVersions = new Set();
      this.pendingInstall = null;
      this.storeError = {
        code: "UPDATE_STORE_CORRUPT",
        message: "Saved update preferences are unreadable. The original file was preserved for recovery.",
        causeCode: error?.code || "INVALID_JSON",
      };
      this.state.error = this.storeError.message;
      return;
    }
    const schemaVersion = Number.isInteger(store?.schemaVersion) ? store.schemaVersion : 0;
    if (schemaVersion > UPDATE_STORE_SCHEMA_VERSION) {
      this.skippedVersions = new Set();
      this.storeError = {
        code: "UPDATE_STORE_SCHEMA_UNSUPPORTED",
        message: "Saved update preferences were created by a newer application version.",
        schemaVersion,
        supportedSchemaVersion: UPDATE_STORE_SCHEMA_VERSION,
      };
      this.state.error = this.storeError.message;
      return;
    }
    this.skippedVersions = new Set(Array.isArray(store.skippedVersions) ? store.skippedVersions.map(normalizeVersion).filter(Boolean) : []);
    this.pendingInstall = store.pendingInstall && typeof store.pendingInstall === "object" ? sanitize(store.pendingInstall) : null;
    if (schemaVersion < UPDATE_STORE_SCHEMA_VERSION) {
      const backupPath = `${this.storePath}.schema-v${schemaVersion}.backup`;
      const originalBytes = fs.readFileSync(this.storePath);
      const backupExisted = fs.existsSync(backupPath);
      if (!backupExisted) fs.copyFileSync(this.storePath, backupPath, fs.constants.COPYFILE_EXCL);
      // V2-J bullet 6: the rewrite below only runs behind a recovery point that
      // was read back and verified. An unverified copy is refused, not warned
      // past. This store refuses through its own degraded `storeError` channel
      // (as UPDATE_STORE_CORRUPT / UPDATE_STORE_SCHEMA_UNSUPPORTED do) rather
      // than throwing, because loadStore runs during startup IPC registration
      // and a throw there would abort initialization. The refusal still writes
      // nothing, so the store stays byte-identical.
      let recoveryBytes = null;
      try {
        recoveryBytes = fs.readFileSync(backupPath);
      } catch {
        recoveryBytes = null;
      }
      const recoveryVerification = verifyRecoveryPoint({ mode: "bytes", original: originalBytes, copy: recoveryBytes });
      const recoveryTaken = fs.existsSync(backupPath);
      const recoveryVerdict = decideMigrationRecovery({
        storeId: "update-store",
        fromSchemaVersion: schemaVersion,
        toSchemaVersion: UPDATE_STORE_SCHEMA_VERSION,
        recoveryPoint: { canTake: true, taken: recoveryTaken, verified: recoveryVerification.verified },
        // Skipped versions and a handed-off install target are operator state
        // that cannot be rebuilt from anywhere else.
        reconstructible: { isReconstructible: false, source: null },
      });
      if (recoveryVerdict.verdict !== "proceed") {
        if (!backupExisted && recoveryTaken) {
          try { fs.rmSync(backupPath, { force: true }); } catch {}
        }
        this.skippedVersions = new Set();
        this.pendingInstall = null;
        this.storeError = {
          code: "UPDATE_STORE_MIGRATION_RECOVERY_UNVERIFIED",
          message: "Saved update preferences could not be migrated safely because the pre-migration recovery point could not be verified. The original file was preserved.",
          reason: recoveryVerdict.reason,
          verification: recoveryVerification.reason,
        };
        this.state.error = this.storeError.message;
        return;
      }
      this.saveStore();
    }
  }

  saveStore() {
    if (this.storeError) {
      throw Object.assign(new Error(this.storeError.message), {
        code: this.storeError.code,
        details: this.storeError,
      });
    }
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    const tempPath = `${this.storePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify({ schemaVersion: UPDATE_STORE_SCHEMA_VERSION, skippedVersions: [...this.skippedVersions], pendingInstall: this.pendingInstall }, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tempPath, this.storePath);
  }

  reconcilePendingInstall() {
    if (!this.pendingInstall || this.storeError) return this.pendingInstall;
    const current = getReleaseInfo();
    const target = { version: this.pendingInstall.targetVersion, build: this.pendingInstall.targetBuild };
    const reachedTarget = target.version && Number.isInteger(Number(target.build))
      && compareReleaseBuilds(current, target) >= 0;
    if (reachedTarget && this.pendingInstall.status !== "launch-confirmed") {
      this.pendingInstall = { ...this.pendingInstall, status: "launch-confirmed", confirmedAt: new Date().toISOString(), guidance: null };
      this.saveStore();
      this.recordHistory("update-confirmed", {
        fromVersion: this.pendingInstall.previousVersion,
        fromBuild: this.pendingInstall.previousBuild,
        toVersion: current.version,
        toBuild: current.build,
      });
    } else if (!reachedTarget && ["handed-off", "handoff-pending"].includes(this.pendingInstall.status)) {
      // 217-E: "handoff-pending" means the app was closing for the update and
      // stopped before the installer opened (a crash or a forced end).
      this.pendingInstall = {
        ...this.pendingInstall,
        status: "handoff-unconfirmed",
        checkedAt: new Date().toISOString(),
        guidance: "The previous version is still running. Retry the verified installer or reinstall the recorded previous version; user data is stored outside application binaries.",
      };
      this.saveStore();
      this.recordHistory("update-not-confirmed", {
        fromVersion: current.version,
        fromBuild: current.build,
        toVersion: target.version,
        toBuild: target.build,
      });
    }
    return this.pendingInstall;
  }

  readHistory() {
    if (!this.historyPath) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(this.historyPath, "utf8"));
      return Array.isArray(parsed?.entries) ? parsed.entries.filter((entry) => entry && UPDATE_HISTORY_EVENTS.has(entry.event)) : [];
    } catch {
      return [];
    }
  }

  getHistory() {
    return this.readHistory().slice(0, UPDATE_HISTORY_LIMIT);
  }

  // Never throws: a history that cannot be written must not stop an update.
  // Entries hold versions, builds, outcomes and codes only, never paths,
  // URLs or messages that could carry personal data.
  recordHistory(event, details = {}) {
    if (!this.historyPath || !UPDATE_HISTORY_EVENTS.has(event)) return null;
    const toBuild = Number(details.toBuild);
    const fromBuild = Number(details.fromBuild);
    // Only a plain dotted version is kept; anything else (a URL, a path) is dropped.
    const strictVersion = (value) => {
      const version = normalizeVersion(value);
      return /^\d{1,6}(\.\d{1,6}){0,3}$/.test(String(version || "")) ? version : null;
    };
    const entry = {
      id: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
      at: new Date().toISOString(),
      kind: "app",
      event,
      fromVersion: strictVersion(details.fromVersion),
      fromBuild: Number.isInteger(fromBuild) ? fromBuild : null,
      toVersion: strictVersion(details.toVersion),
      toBuild: Number.isInteger(toBuild) ? toBuild : null,
      code: /^[A-Z0-9_]{1,64}$/.test(String(details.code || "")) ? details.code : null,
    };
    try {
      const entries = [entry, ...this.readHistory()].slice(0, UPDATE_HISTORY_LIMIT);
      fs.mkdirSync(path.dirname(this.historyPath), { recursive: true });
      const tempPath = `${this.historyPath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tempPath, `${JSON.stringify({ schemaVersion: 1, entries }, null, 2)}\n`, { mode: 0o600 });
      fs.renameSync(tempPath, this.historyPath);
      return entry;
    } catch (error) {
      this.log("Update history could not be saved.", { code: error?.code || "UPDATE_HISTORY_WRITE_FAILED" }, "warn");
      return null;
    }
  }

  releaseTarget() {
    const current = getReleaseInfo();
    return {
      fromVersion: current.version,
      fromBuild: current.build,
      toVersion: this.state.latest?.latestReleaseVersion || null,
      toBuild: this.state.latest?.latestBuild ?? null,
    };
  }

  // 218-F: the user can stop a running download. The partial file is removed
  // by downloadFile's abort path and the state reads "cancelled", not failed.
  cancelDownload() {
    if (!this.state.downloadInFlight || !this.activeDownload) {
      return { cancelled: false, message: "No update is downloading.", state: this.getState() };
    }
    this.cancelRequested = true;
    this.log("Download cancel requested.");
    this.activeDownload.abort();
    return { cancelled: true };
  }

  log(message, details = {}, level = "info") {
    const safeDetails = sanitizeForDiagnostics(details);
    if (safeDetails && typeof safeDetails === "object" && !Array.isArray(safeDetails)) delete safeDetails.stack;
    const entry = sanitize({ at: new Date().toISOString(), level, message, details: safeDetails });
    this.logs.push(entry);
    this.logs = this.logs.slice(-250);
    const logger = level === "error" ? console.error : level === "warn" ? console.warn : console.info;
    logger("[Updates]", entry.message, entry.details);
  }

  emitStatus(type, payload = {}) {
    const message = { type, state: this.getState(), ...payload };
    (BrowserWindow?.getAllWindows?.() || []).forEach((window) => {
      if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
        try {
          window.webContents.send(UPDATE_STATUS_CHANNEL, message);
        } catch {
          // The renderer can disappear between the liveness check and send during shutdown or failed launches.
        }
      }
    });
    this.emit("status", message);
  }

  // Seam for tests; production always uses the shared Authenticode policy.
  verifyInstallerSignature(filePath) {
    return verifyInstallerSignature(filePath);
  }

  getState() {
    return {
      ...this.state,
      skippedVersions: [...this.skippedVersions],
      pendingInstall: this.pendingInstall,
      storeError: this.storeError,
      logs: this.logs,
    };
  }

  requestText(url, headers = {}) {
    return new Promise((resolve, reject) => {
      const request = getRequestModule(url).get(url, {
        headers: {
          ...headers,
          "User-Agent": `AnxOS-Control-Center/${app.getVersion()}`,
        },
      }, (response) => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
          response.resume();
          this.requestText(resolveRedirectUrl(response.headers.location, url), headers).then(resolve, reject);
          return;
        }
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          if (response.statusCode < 200 || response.statusCode >= 300) {
            const error = new Error(`Update metadata request failed with HTTP ${response.statusCode}: ${body.slice(0, 240)}`);
            error.statusCode = response.statusCode;
            reject(error);
            return;
          }
          resolve(body);
        });
      });
      this.activeRequests.add(request);
      const releaseRequest = () => this.activeRequests.delete(request);
      request.once("close", releaseRequest);
      request.setTimeout(15000, () => request.destroy(Object.assign(new Error("Update metadata request timed out."), { code: "ETIMEDOUT" })));
      request.on("error", reject);
    });
  }

  async requestJson(url) {
    const body = await this.requestText(url, { "Accept": "application/vnd.github+json" });
    try {
      return JSON.parse(body);
    } catch (error) {
      throw new Error(`Update metadata response was not valid JSON: ${error.message}`);
    }
  }

  resolveUpdateResult(release, sourceUrl) {
    const currentRelease = getReleaseInfo();
    const latestVersion = normalizeVersion(release?.version || release?.tag_name || release?.name);
    const latestBuild = extractReleaseBuild(release?.build, release?.buildNumber, release?.tag_name, release?.name);
    const currentVersion = currentRelease.version;
    const currentBuild = currentRelease.build;
    const asset = pickUpdateAsset(release);
    const releaseKey = latestBuild === null ? latestVersion : `${latestVersion}-build${latestBuild}`;
    const skipped = releaseKey ? this.skippedVersions.has(releaseKey) : false;
    const newer = Boolean(latestVersion && compareReleaseBuilds({ version: latestVersion, build: latestBuild }, { version: currentVersion, build: currentBuild }) > 0);
    const channelMatch = resolveChannelMatch(release?.channel, currentRelease.channel);
    const hasUpdate = Boolean(newer && asset && channelMatch.matches);
    if (newer && !channelMatch.matches) {
      this.log("A newer release on another channel was not offered.", {
        code: "UPDATE_CHANNEL_MISMATCH",
        releaseChannel: channelMatch.releaseChannel,
        installedChannel: channelMatch.installedChannel,
        latestBuild,
      }, "warn");
    }
    const latestLabel = release?.releaseLabel || formatReleaseLabel(latestVersion, latestBuild, release?.channel || "");
    const currentLabel = currentRelease.compactLabel;
    // Downgrade signalling: an update check must never imply that going back to
    // an older build is safe. A missing contract, a degraded store, or a running
    // build below the data schema all produce an explicit warning instead of
    // silent, preservation-only guidance.
    const rollbackGuidance = evaluateRollbackGuidance(release?.rollbackGuidance, currentBuild);
    if (rollbackGuidance.warning) {
      this.log("Rollback caveat.", {
        code: rollbackGuidance.contractPresent ? "ROLLBACK_DEGRADED_OR_UNREADABLE" : "ROLLBACK_CONTRACT_MISSING",
        installedBuild: currentBuild,
        dataSchemaStatus: rollbackGuidance.dataSchemaStatus,
        installedBuildVsDataSchema: rollbackGuidance.installedBuildVsDataSchema,
        message: rollbackGuidance.warning,
      }, "warn");
    }
    return {
      hasUpdate,
      skipped,
      currentVersion: currentLabel,
      currentReleaseVersion: currentVersion,
      currentBuild,
      latestVersion: latestLabel || latestVersion || null,
      latestReleaseVersion: latestVersion || null,
      latestBuild,
      channel: release?.channel || null,
      installedChannel: channelMatch.installedChannel,
      // Set only when a newer build exists on a channel this install is not
      // on: the UI says so and leaves switching to the user.
      otherChannelRelease: newer && !channelMatch.matches
        ? { channel: channelMatch.releaseChannel, label: latestLabel || latestVersion }
        : null,
      releaseKey,
      releaseName: release?.name || release?.tag_name || null,
      releaseDate: release?.published_at || null,
      releaseNotes: release?.body || "",
      releaseUrl: release?.html_url || sourceUrl || `https://github.com/${UPDATE_REPOSITORY}/releases`,
      publishedAt: release?.published_at || null,
      sourceUrl,
      rollbackGuidance,
      asset: asset ? {
        name: asset.name,
        size: asset.size,
        downloadUrl: asset.browser_download_url,
        platform: normalizeAssetPlatform(asset.platform) || inferAssetPlatform(asset.name),
        architecture: normalizeAssetArchitecture(asset.architecture || asset.arch),
        sha256: normalizeSha256(asset.sha256 || asset.checksum || asset.digest),
      } : null,
    };
  }

  async check(options = {}) {
    if (this.state.checkInFlight) {
      this.log("Update check already running.", { source: options.source || "manual" }, "warn");
      return this.getState();
    }
    this.state.checkInFlight = true;
    this.state.status = "checking";
    this.state.error = null;
    this.log("Checking for updates.", { source: options.source || "manual", silent: Boolean(options.silent) });
    this.emitStatus("checking");
    const checkedSources = [];
    try {
      let release = null;
      let sourceUrl = "";
      for (const manifestUrl of UPDATE_MANIFEST_URLS) {
        try {
          checkedSources.push(manifestUrl);
          release = normalizeManifestRelease(await this.requestJson(manifestUrl), manifestUrl);
          sourceUrl = manifestUrl;
          break;
        } catch (error) {
          this.log("Update manifest check failed.", { message: error?.message || String(error), url: safeLogUrl(manifestUrl) }, "warn");
        }
      }
      // Each Releases-repository source tries the new name, then the legacy
      // name only after a 404 or no answer.
      const fromRepositories = async (label, urlFor, read) => {
        try {
          const answer = await withRepositoryFallback(UPDATE_REPOSITORIES, async (repository) => {
            const url = urlFor(repository);
            checkedSources.push(url);
            return { url, value: await read(url) };
          }, { onFallback: ({ from, to, status, code }) => this.log("Release repository not found under its new name; trying the legacy name.", { from, to, status, code }, "warn") });
          sourceUrl = answer.value.url;
          return answer.value.value;
        } catch (error) {
          this.log(`${label} failed.`, { message: error?.message || String(error) }, error?.statusCode === 404 ? "warn" : "error");
          return null;
        }
      };
      if (!release) release = await fromRepositories("Update manifest check", manifestUrlFor, async (url) => normalizeManifestRelease(await this.requestJson(url), url));
      if (!release) release = await fromRepositories("GitHub release check", releasesUrlFor, async (url) => pickLatestPublishedRelease(await this.requestJson(url)));
      if (!release) release = await fromRepositories("GitHub latest release check", latestReleaseUrlFor, (url) => this.requestJson(url));
      if (!release) {
        for (const websiteConfigUrl of WEBSITE_CONFIG_URLS) {
          try {
            checkedSources.push(websiteConfigUrl);
            release = parseWebsiteConfigRelease(await this.requestText(websiteConfigUrl), websiteConfigUrl);
            if (release) {
              sourceUrl = websiteConfigUrl;
              break;
            }
          } catch (error) {
            this.log("Website update config check failed.", { message: error?.message || String(error), url: safeLogUrl(websiteConfigUrl) }, "warn");
          }
        }
      }
      if (!release) {
        this.state.status = "unavailable";
        this.state.latest = { hasUpdate: false, releaseUnavailable: true, message: "No update release is published yet.", checkedSources };
        this.state.lastCheckedAt = new Date().toISOString();
        this.state.checkInFlight = false;
        this.log("No update release is published yet.", { checkedSources }, "warn");
        this.emitStatus("unavailable", { update: this.state.latest });
        return this.state.latest;
      }
      const result = this.resolveUpdateResult(release, sourceUrl);
      this.state.latest = result;
      this.state.lastCheckedAt = new Date().toISOString();
      if (result.hasUpdate) {
        this.state.status = result.skipped ? "skipped" : "available";
        this.log("Update available.", { latestVersion: result.latestVersion, skipped: result.skipped, asset: result.asset?.name || null });
        const shouldNotify = !result.skipped && (!this.notifiedVersions.has(result.latestVersion) || options.forceNotify);
        if (shouldNotify) this.notifiedVersions.add(result.latestVersion);
        this.state.checkInFlight = false;
        this.emitStatus("available", { update: result, notify: shouldNotify });
      } else {
        this.state.status = "up-to-date";
        this.state.checkInFlight = false;
        this.log("No updates available.", { currentVersion: result.currentVersion, latestVersion: result.latestVersion });
        this.emitStatus("not-available", { update: result });
      }
      return result;
    } catch (error) {
      this.state.status = "error";
      this.state.checkInFlight = false;
      this.state.error = error?.message || "Update check failed.";
      this.log("Update check failed.", { code: error?.code || "UPDATE_CHECK_FAILED", message: this.state.error }, "error");
      this.emitStatus("error", { message: this.state.error });
      return { hasUpdate: false, error: this.state.error };
    } finally {
      this.state.checkInFlight = false;
    }
  }

  downloadFile(url, destinationPath, options = {}) {
    return new Promise((resolve, reject) => {
      const expectedSha256 = normalizeSha256(options.sha256);
      if (!expectedSha256) {
        reject(Object.assign(new Error("Update metadata does not include a SHA-256 checksum."), { code: "UPDATE_CHECKSUM_REQUIRED" }));
        return;
      }
      fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
      const tempPath = `${destinationPath}.${process.pid}.${Date.now()}.${crypto.randomBytes(6).toString("hex")}.part`;
      const expectedSize = Number(options.size || 0);
      const controller = new AbortController();
      this.activeDownload = controller;
      let settled = false;
      let currentRequest = null;
      let currentResponse = null;
      let fileStream = null;
      const cleanupPartial = () => fs.rmSync(tempPath, { force: true });
      const finishReject = (error) => {
        if (settled) return;
        settled = true;
        if (this.activeDownload === controller) this.activeDownload = null;
        fs.rm(tempPath, { force: true }, () => reject(error));
      };
      const finishResolve = () => {
        if (settled) return;
        settled = true;
        if (this.activeDownload === controller) this.activeDownload = null;
        resolve(destinationPath);
      };
      controller.signal.addEventListener("abort", () => {
        const error = Object.assign(new Error("Update download was cancelled."), { code: "UPDATE_CANCELLED" });
        currentRequest?.destroy(error);
        currentResponse?.destroy(error);
        fileStream?.destroy(error);
        finishReject(error);
      }, { once: true });

      const beginRequest = (requestUrl, redirectCount = 0) => {
        if (redirectCount > 5) {
          finishReject(new Error("Too many redirects while downloading update."));
          return;
        }
        currentRequest = getRequestModule(requestUrl).get(requestUrl, {
          headers: {
            "Accept": "application/octet-stream",
            "User-Agent": `AnxOS-Control-Center/${app?.getVersion?.() || "unknown"}`,
          },
        }, (response) => {
          currentResponse = response;
          if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
            response.resume();
            beginRequest(resolveRedirectUrl(response.headers.location, requestUrl), redirectCount + 1);
            return;
          }
        if (response.statusCode < 200 || response.statusCode >= 300) {
          let body = "";
          response.setEncoding("utf8");
          response.on("data", (chunk) => {
            if (body.length < 512) body += chunk;
          });
          response.on("end", () => {
            const blockedOriginalGitHubDownload = isBlockedDownloadStatus(response.statusCode) && isGitHubDownloadUrl(url);
            const blockedRedirectedGitHubDownload = isBlockedDownloadStatus(response.statusCode) && isGitHubDownloadUrl(requestUrl);
            const suffix = blockedOriginalGitHubDownload || blockedRedirectedGitHubDownload
              ? " The release asset is not publicly downloadable by the desktop app. Open the release in your browser, or publish/mirror the release assets to public storage."
              : "";
            finishReject(new Error(`Update download failed with HTTP ${response.statusCode}.${suffix}${body ? ` ${body.slice(0, 160)}` : ""}`));
          });
          return;
        }
        const totalBytes = Number.parseInt(response.headers["content-length"], 10) || 0;
        let receivedBytes = 0;
        const digest = crypto.createHash("sha256");
        fileStream = fs.createWriteStream(tempPath, { flags: "wx", mode: 0o600 });
        response.on("data", (chunk) => {
          receivedBytes += chunk.length;
          digest.update(chunk);
          options.onProgress?.({ receivedBytes, totalBytes: expectedSize || totalBytes, percent: (expectedSize || totalBytes) > 0 ? Math.round((receivedBytes / (expectedSize || totalBytes)) * 100) : null });
        });
        response.on("error", finishReject);
        response.pipe(fileStream);
        fileStream.on("finish", () => {
          fileStream.close(() => {
            const requiredBytes = expectedSize || totalBytes;
            if (requiredBytes > 0 && receivedBytes !== requiredBytes) {
              finishReject(new Error(`Update download was incomplete (${receivedBytes} of ${requiredBytes} bytes).`));
              return;
            }
            const actualSha256 = digest.digest("hex");
            if (!expectedSha256 || actualSha256 !== expectedSha256) {
              finishReject(Object.assign(new Error(expectedSha256 ? "Update checksum verification failed." : "Update metadata does not include a SHA-256 checksum."), {
                code: expectedSha256 ? "UPDATE_CHECKSUM_MISMATCH" : "UPDATE_CHECKSUM_REQUIRED",
              }));
              return;
            }
            fs.link(tempPath, destinationPath, (linkError) => {
              if (linkError) {
                finishReject(Object.assign(new Error(linkError.code === "EEXIST" ? "The update destination already exists." : `Update download could not be committed: ${linkError.message}`), { code: "UPDATE_DOWNLOAD_COMMIT_FAILED" }));
                return;
              }
              cleanupPartial();
              finishResolve();
            });
          });
        });
        fileStream.on("error", finishReject);
        });
        currentRequest.setTimeout(120000, () => currentRequest.destroy(new Error("Update download timed out.")));
        currentRequest.on("error", finishReject);
      };
      beginRequest(url);
    });
  }

  async download() {
    if (this.state.downloadInFlight) {
      this.log("Download request ignored; update is already downloading.", {}, "warn");
      return { downloading: true, state: this.getState() };
    }
    const update = this.state.latest?.hasUpdate ? this.state.latest : await this.check({ silent: false, source: "download" });
    if (!update?.hasUpdate || !update.asset?.downloadUrl) {
      return { downloaded: false, message: "No update is available.", state: this.getState() };
    }
    this.state.downloadInFlight = true;
    this.cancelRequested = false;
    this.state.error = null;
    this.state.downloadedPath = null;
    this.state.signature = null;
    this.state.status = "downloading";
    this.state.progress = { receivedBytes: 0, totalBytes: update.asset.size || 0, percent: 0 };
    const destinationPath = createDownloadPath(getUpdateDownloadDirectory(), sanitizeFileName(update.asset.name));
    this.log("Download started.", { asset: update.asset.name, destinationPath });
    this.emitStatus("download-started", { update, path: destinationPath });
    try {
      const downloadedPath = await this.downloadFile(update.asset.downloadUrl, destinationPath, {
        size: update.asset.size,
        sha256: update.asset.sha256,
        onProgress: (progress) => {
          this.state.progress = progress;
          this.log("Download progress.", progress);
          this.emitStatus("download-progress", { progress });
        },
      });
      this.state.downloadInFlight = false;
      this.state.downloadedPath = downloadedPath;
      this.state.status = "downloaded";
      this.state.progress = { ...this.state.progress, percent: 100 };
      this.log("Download completed.", { path: downloadedPath });
      this.recordHistory("download-verified", this.releaseTarget());
      this.emitStatus("downloaded", { update, path: downloadedPath });
      return { downloaded: true, path: downloadedPath, update, state: this.getState() };
    } catch (error) {
      this.state.downloadInFlight = false;
      if (this.cancelRequested && error?.code === "UPDATE_CANCELLED") {
        this.cancelRequested = false;
        this.state.status = "cancelled";
        this.state.error = null;
        this.state.progress = null;
        this.log("Download cancelled; the partial file was removed.");
        this.recordHistory("download-cancelled", this.releaseTarget());
        this.emitStatus("download-cancelled", {});
        return { downloaded: false, cancelled: true, state: this.getState() };
      }
      this.recordHistory("download-failed", { ...this.releaseTarget(), code: error?.code || "UPDATE_DOWNLOAD_FAILED" });
      this.state.status = "error";
      this.state.error = error?.message || "Update download failed.";
      this.log("Download failed.", { code: error?.code || "UPDATE_DOWNLOAD_FAILED", message: this.state.error }, "error");
      this.emitStatus("download-error", { message: this.state.error });
      return { downloaded: false, error: this.state.error, state: this.getState() };
    } finally {
      this.state.downloadInFlight = false;
    }
  }

  async install() {
    if (!this.state.downloadedPath) return { installed: false, message: "No downloaded update is ready." };
    // Only a launch that is still being verified or opened is refused (a
    // double click). A handed-off installer may have been cancelled, blocked
    // by Windows or closed while this session keeps running, so Install opens
    // the verified installer again instead of silently doing nothing; the
    // installer itself allows only one running copy.
    if (this.installInFlight || this.closingForInstall) {
      return { installed: false, alreadyRequested: true, pendingInstall: this.pendingInstall, state: this.getState() };
    }
    this.installInFlight = true;
    const reopening = this.pendingInstall?.status === "handed-off";
    try {
      if (this.installHandoff) {
        const blocking = await this.installHandoff.findBlockingWork();
        if (blocking.length) {
          this.log("Install postponed until work on this PC finishes.", { blocking: blocking.map((entry) => entry.kind || entry.source) }, "warn");
          this.recordHistory("install-postponed", { ...this.releaseTarget(), code: "UPDATE_BUSY" });
          return {
            installed: false,
            code: "UPDATE_BUSY",
            error: this.installHandoff.describeBlockingWork(blocking),
            busy: blocking.map(({ label, kind, source }) => ({ label, kind, source })),
          };
        }
      }
      await verifyUpdateArtifact(this.state.downloadedPath, this.state.latest?.asset);
      // Phase 9: a Windows installer must also carry a valid Authenticode
      // signature from the AnxOS Control Center publisher. The checksum above
      // only proves the bytes match the (unsigned) release metadata.
      const signature = await this.verifyInstallerSignature(this.state.downloadedPath);
      this.state.signature = signature;
      if (signature.applicable) this.log("Installer signature verified.", { publisher: signature.publisher, issuer: signature.issuer, timestamped: signature.timestamped });
      const previous = getReleaseInfo();
      this.pendingInstall = sanitize({
        status: "handoff-pending",
        previousVersion: previous.version,
        previousBuild: previous.build,
        targetVersion: this.state.latest?.latestReleaseVersion || this.state.latest?.version || null,
        targetBuild: this.state.latest?.latestBuild ?? null,
        artifactName: this.state.latest?.asset?.name || path.basename(this.state.downloadedPath),
        sha256: this.state.latest?.asset?.sha256 || null,
        signaturePublisher: signature.applicable ? signature.publisher : null,
        requestedAt: new Date().toISOString(),
      });
      this.saveStore();
      this.log(reopening ? "Install requested again after an earlier handoff." : "Install requested.", { path: this.state.downloadedPath });
      if (this.installHandoff) {
        this.pendingInstallerPath = this.state.downloadedPath;
        this.closingForInstall = true;
        this.log("Closing the app before the installer starts.", { path: this.state.downloadedPath });
        this.installHandoff.requestQuit();
        return { installed: true, closing: true };
      }
      const launchError = await shell.openPath(this.state.downloadedPath);
      if (launchError) throw Object.assign(new Error(`The update installer could not be opened: ${launchError}`), { code: "UPDATE_INSTALLER_OPEN_FAILED" });
      this.pendingInstall = { ...this.pendingInstall, status: "handed-off", handedOffAt: new Date().toISOString() };
      this.saveStore();
      this.log("Install handoff completed.", { path: this.state.downloadedPath });
      this.recordHistory("installer-opened", this.releaseTarget());
      return { installed: true };
    } catch (error) {
      if (this.pendingInstall?.status === "handoff-pending") {
        this.pendingInstall = { ...this.pendingInstall, status: "handoff-failed", failedAt: new Date().toISOString(), errorCode: error?.code || "UPDATE_INSTALL_FAILED" };
        try { this.saveStore(); } catch {}
      }
      this.recordHistory("install-failed", { ...this.releaseTarget(), code: error?.code || "UPDATE_INSTALL_FAILED" });
      if (String(error?.code || "").startsWith("UPDATE_INSTALLER_")) {
        this.state.signature = { applicable: true, verified: false, code: error.code, ...(error.details || {}) };
      }
      this.state.status = "error";
      this.state.error = error?.message || "The update installer could not be opened.";
      this.log("Install handoff failed.", { code: error?.code || "UPDATE_INSTALL_FAILED", message: this.state.error }, "error");
      this.emitStatus("install-error", { code: error?.code || "UPDATE_INSTALL_FAILED", message: this.state.error });
      return { installed: false, code: error?.code || "UPDATE_INSTALL_FAILED", error: this.state.error, state: this.getState() };
    } finally {
      this.installInFlight = false;
    }
  }

  // Called by main.js at the end of its shutdown, once servers are stopped and
  // pending writes are saved. Opens the verified installer prepared by install().
  async completeInstallHandoff() {
    const installerPath = this.pendingInstallerPath;
    if (!installerPath) return { opened: false };
    this.pendingInstallerPath = null;
    try {
      const launchError = await shell.openPath(installerPath);
      if (launchError) throw Object.assign(new Error(`The update installer could not be opened: ${launchError}`), { code: "UPDATE_INSTALLER_OPEN_FAILED" });
      this.pendingInstall = { ...this.pendingInstall, status: "handed-off", handedOffAt: new Date().toISOString() };
      this.saveStore();
      this.log("Install handoff completed after shutdown.", { path: installerPath });
      this.recordHistory("installer-opened", {
        fromVersion: this.pendingInstall?.previousVersion,
        fromBuild: this.pendingInstall?.previousBuild,
        toVersion: this.pendingInstall?.targetVersion,
        toBuild: this.pendingInstall?.targetBuild,
      });
      return { opened: true };
    } catch (error) {
      this.pendingInstall = { ...this.pendingInstall, status: "handoff-failed", failedAt: new Date().toISOString(), errorCode: error?.code || "UPDATE_INSTALL_FAILED" };
      try { this.saveStore(); } catch {}
      this.recordHistory("install-failed", {
        fromVersion: this.pendingInstall?.previousVersion,
        fromBuild: this.pendingInstall?.previousBuild,
        toVersion: this.pendingInstall?.targetVersion,
        toBuild: this.pendingInstall?.targetBuild,
        code: error?.code || "UPDATE_INSTALL_FAILED",
      });
      this.log("Install handoff failed after shutdown.", { code: error?.code || "UPDATE_INSTALL_FAILED", message: error?.message || String(error) }, "error");
      return { opened: false, code: error?.code || "UPDATE_INSTALL_FAILED" };
    }
  }

  async openRelease() {
    const releaseUrl = this.state.latest?.releaseUrl || `https://github.com/${UPDATE_REPOSITORY}/releases/latest`;
    await openExternalUrl(releaseUrl, { source: "updates-release" });
    return { opened: true };
  }

  async openDownload() {
    const downloadUrl = this.state.latest?.asset?.downloadUrl || this.state.latest?.releaseUrl || `https://github.com/${UPDATE_REPOSITORY}/releases/latest`;
    await openExternalUrl(downloadUrl, { source: "updates-download" });
    return { opened: true };
  }

  skip(version) {
    const target = this.state.latest?.releaseKey || normalizeVersion(version || this.state.latest?.latestReleaseVersion || this.state.latest?.latestVersion);
    if (target) {
      if (this.storeError) {
        throw Object.assign(new Error(this.storeError.message), {
          code: this.storeError.code,
          details: this.storeError,
        });
      }
      this.skippedVersions.add(target);
      this.saveStore();
      this.state.status = "skipped";
      if (this.state.latest && (this.state.latest.releaseKey === target || normalizeVersion(this.state.latest.latestVersion) === target)) {
        this.state.latest = { ...this.state.latest, skipped: true };
      }
      this.log("Skipped update version.", { version: target });
      this.emitStatus("skipped", { version: target });
    }
    return this.getState();
  }
}

module.exports = {
  ROLLBACK_STATUSES,
  UPDATE_HISTORY_EVENTS,
  UPDATE_HISTORY_FILENAME,
  UPDATE_HISTORY_LIMIT,
  resolveChannelMatch,
  UPDATE_STATUS_CHANNEL,
  UPDATE_STORE_SCHEMA_VERSION,
  UpdateManager,
  compareVersions,
  compareReleaseBuilds,
  evaluateRollbackGuidance,
  extractReleaseBuild,
  formatReleaseLabel,
  normalizeRollbackGuidance,
  normalizeRollbackStatus,
  normalizeVersion,
  pickLatestPublishedRelease,
  parseWebsiteConfigRelease,
  pickUpdateAsset,
  resolveRedirectUrl,
  verifyUpdateArtifact,
  worstRollbackStatus,
};
