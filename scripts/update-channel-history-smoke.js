#!/usr/bin/env node
// Build 218-F: update channels, wrong platforms, download cancel, failure
// states and the app's update history.
//   C1-C5  a release is offered only on the installed channel
//   P1-P2  wrong platform and architecture assets are never picked
//   X1-X3  cancel removes the partial file and is not reported as a failure;
//          a bad checksum is a failure and never a success
//   H1-H4  history: events, bounded size, no paths or URLs, reconcile states
const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const {
  UpdateManager,
  UPDATE_HISTORY_LIMIT,
  pickUpdateAsset,
  resolveChannelMatch,
} = require("../src/services/updateManager");
const { getReleaseInfo } = require("../src/shared/releaseConfig");

const results = [];
async function check(id, name, fn) {
  try {
    await fn();
    results.push({ id, name, ok: true });
    console.log(`PASS ${id} ${name}`);
  } catch (error) {
    results.push({ id, name, ok: false });
    console.error(`FAIL ${id} ${name}: ${error.message}`);
  }
}

const current = getReleaseInfo();
const extension = process.platform === "win32" ? ".exe" : process.platform === "linux" ? ".deb" : ".dmg";
const uniq = crypto.randomBytes(4).toString("hex");

function release({ channel, build = current.build + 100, assets } = {}) {
  return {
    version: current.version,
    build,
    channel,
    assets: assets || [{
      name: `AnxOS-Control-Center-Setup-${current.version}-build${build}-${uniq}${extension}`,
      size: 6 * 1024 * 1024,
      browser_download_url: "https://example.invalid/setup",
      sha256: "a".repeat(64),
    }],
  };
}

function managerWithHistory(root) {
  const manager = new UpdateManager();
  manager.storePath = path.join(root, "updates.json");
  manager.historyPath = path.join(root, "app-update-history.json");
  return manager;
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "anx-update-218-"));
  const downloadsBefore = new Set(fs.readdirSync(os.tmpdir()));
  const payload = Buffer.from("anxhost update fixture\n".repeat(300000));
  const sha256 = crypto.createHash("sha256").update(payload).digest("hex");
  const server = http.createServer((request, response) => {
    if (request.url === "/slow") {
      response.writeHead(200, { "Content-Length": payload.length });
      const timer = setInterval(() => response.write(payload.subarray(0, 1024)), 10);
      response.on("close", () => clearInterval(timer));
      return;
    }
    response.writeHead(200, { "Content-Length": payload.length });
    response.end(payload);
  });
  const port = await listen(server);

  await check("C1", "a release on the installed channel is offered", () => {
    const manager = managerWithHistory(root);
    const result = manager.resolveUpdateResult(release({ channel: current.channel }), "fixture");
    assert.strictEqual(result.hasUpdate, true);
    assert.strictEqual(result.otherChannelRelease, null);
  });
  await check("C2", "a newer Beta release is not offered to a Private Alpha install, and is reported", () => {
    const manager = managerWithHistory(root);
    assert.strictEqual(current.channel, "Private Alpha", "fixture assumes the shipped channel");
    const result = manager.resolveUpdateResult(release({ channel: "Beta" }), "fixture");
    assert.strictEqual(result.hasUpdate, false);
    assert.deepStrictEqual(result.otherChannelRelease?.channel, "Beta");
    assert.strictEqual(result.installedChannel, "Private Alpha");
    assert(manager.logs.some((entry) => entry.details?.code === "UPDATE_CHANNEL_MISMATCH"), "the refusal is logged with its code");
  });
  await check("C3", "metadata without a channel keeps the earlier behaviour (older paths)", () => {
    const manager = managerWithHistory(root);
    const result = manager.resolveUpdateResult(release({ channel: "" }), "fixture");
    assert.strictEqual(result.hasUpdate, true);
  });
  await check("C4", "Development and Stable are separate channels", () => {
    assert.strictEqual(resolveChannelMatch("Development", "Private Alpha").matches, false);
    assert.strictEqual(resolveChannelMatch("Stable", "Private Alpha").matches, false);
    assert.strictEqual(resolveChannelMatch("Stable", "Beta").matches, false);
  });
  await check("C5", "spelling variants of the same channel match", () => {
    assert.strictEqual(resolveChannelMatch("private alpha", "Private Alpha").matches, true);
    assert.strictEqual(resolveChannelMatch("Private_Alpha", "Private Alpha").matches, true);
    assert.strictEqual(resolveChannelMatch("private-alpha", "Private Alpha").matches, true);
  });
  await check("C6", "an older release on another channel is not reported as an update", () => {
    const manager = managerWithHistory(root);
    const result = manager.resolveUpdateResult(release({ channel: "Beta", build: current.build - 1 }), "fixture");
    assert.strictEqual(result.hasUpdate, false);
    assert.strictEqual(result.otherChannelRelease, null);
  });

  await check("P1", "an asset for another platform is never picked", () => {
    const foreign = process.platform === "win32" ? ".deb" : ".exe";
    const picked = pickUpdateAsset({ assets: [{ name: `AnxOS-Setup-2.0${foreign}`, size: 6 * 1024 * 1024, browser_download_url: "https://example.invalid/x" }] });
    assert.strictEqual(picked, null);
  });
  await check("P2", "an asset for another architecture is never picked", () => {
    const otherArch = process.arch === "arm64" ? "x64" : "arm64";
    const picked = pickUpdateAsset({ assets: [{ name: `AnxOS-Setup-2.0${extension}`, size: 6 * 1024 * 1024, browser_download_url: "https://example.invalid/x", platform: process.platform, architecture: otherArch }] });
    assert.strictEqual(picked, null);
  });

  await check("X1", "cancel stops the download, removes the partial file, and reads cancelled (not failed)", async () => {
    const manager = managerWithHistory(root);
    const update = manager.resolveUpdateResult(release({ channel: current.channel }), "fixture");
    update.asset = { ...update.asset, downloadUrl: `http://127.0.0.1:${port}/slow`, size: payload.length, sha256 };
    manager.state.latest = update;
    const statuses = [];
    manager.on("status", (message) => statuses.push(message.type));
    const pending = manager.download();
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.strictEqual(manager.state.status, "downloading");
    const cancel = manager.cancelDownload();
    assert.strictEqual(cancel.cancelled, true);
    const outcome = await pending;
    assert.strictEqual(outcome.cancelled, true);
    assert.strictEqual(outcome.downloaded, false);
    assert.strictEqual(manager.state.status, "cancelled");
    assert.strictEqual(manager.state.error, null, "a cancel is not an error");
    assert.strictEqual(manager.state.downloadedPath, null);
    assert(statuses.includes("download-cancelled") && !statuses.includes("download-error") && !statuses.includes("downloaded"));
    const leftovers = fs.readdirSync(os.tmpdir()).filter((name) => !downloadsBefore.has(name) && name.includes(uniq));
    assert.deepStrictEqual(leftovers, [], "no partial or committed file is left");
    assert.strictEqual(manager.getHistory()[0].event, "download-cancelled");
  });
  await check("X2", "cancel with nothing downloading does nothing", () => {
    const manager = managerWithHistory(root);
    assert.strictEqual(manager.cancelDownload().cancelled, false);
  });
  await check("X3", "a corrupted download is a failure, never a success", async () => {
    const manager = managerWithHistory(root);
    const update = manager.resolveUpdateResult(release({ channel: current.channel }), "fixture");
    update.asset = { ...update.asset, downloadUrl: `http://127.0.0.1:${port}/full`, size: payload.length, sha256: "b".repeat(64) };
    manager.state.latest = update;
    const outcome = await manager.download();
    assert.strictEqual(outcome.downloaded, false);
    assert.strictEqual(manager.state.status, "error");
    assert.strictEqual(manager.state.downloadedPath, null);
    const entry = manager.getHistory()[0];
    assert.strictEqual(entry.event, "download-failed");
    assert.strictEqual(entry.code, "UPDATE_CHECKSUM_MISMATCH");
    const leftovers = fs.readdirSync(os.tmpdir()).filter((name) => !downloadsBefore.has(name) && name.includes(uniq));
    assert.deepStrictEqual(leftovers, [], "nothing is committed after a checksum failure");
  });

  await check("H1", "history holds versions and codes only: no paths, URLs or free text", () => {
    const manager = managerWithHistory(root);
    manager.recordHistory("install-failed", { fromVersion: "2.0", fromBuild: 217, toVersion: "2.0", toBuild: 218, code: "C:\\Users\\Someone\\secret.exe" });
    manager.recordHistory("download-failed", { toVersion: "https://user:pw@example.invalid/?token=x", code: "UPDATE_CHECKSUM_MISMATCH" });
    const text = fs.readFileSync(manager.historyPath, "utf8");
    assert(!/Users|secret|example\.invalid|token|pw@/.test(text), text);
    assert.strictEqual(manager.getHistory()[1].code, null, "a code that is not a code is dropped");
    assert.strictEqual(manager.recordHistory("not-an-event", {}), null);
  });
  await check("H2", "history is bounded", () => {
    const manager = managerWithHistory(root);
    for (let index = 0; index < UPDATE_HISTORY_LIMIT + 15; index += 1) manager.recordHistory("download-verified", { toBuild: index });
    assert.strictEqual(manager.getHistory().length, UPDATE_HISTORY_LIMIT);
    assert.strictEqual(manager.getHistory()[0].toBuild, UPDATE_HISTORY_LIMIT + 14, "newest first");
  });
  await check("H3", "a handed-off install that never arrived is recorded as not confirmed", () => {
    const dir = fs.mkdtempSync(path.join(root, "h3-"));
    const manager = managerWithHistory(dir);
    manager.pendingInstall = { status: "handed-off", previousVersion: current.version, previousBuild: current.build, targetVersion: current.version, targetBuild: current.build + 1 };
    manager.reconcilePendingInstall();
    assert.strictEqual(manager.pendingInstall.status, "handoff-unconfirmed");
    assert.strictEqual(manager.getHistory()[0].event, "update-not-confirmed");
    manager.reconcilePendingInstall();
    assert.strictEqual(manager.getHistory().length, 1, "reconcile records it once");
  });
  await check("H4", "a handed-off install that arrived is recorded as confirmed", () => {
    const dir = fs.mkdtempSync(path.join(root, "h4-"));
    const manager = managerWithHistory(dir);
    manager.pendingInstall = { status: "handed-off", previousVersion: current.version, previousBuild: current.build - 1, targetVersion: current.version, targetBuild: current.build };
    manager.reconcilePendingInstall();
    assert.strictEqual(manager.pendingInstall.status, "launch-confirmed");
    const entry = manager.getHistory()[0];
    assert.strictEqual(entry.event, "update-confirmed");
    assert.strictEqual(entry.toBuild, current.build);
    assert.strictEqual(entry.fromBuild, current.build - 1);
  });

  server.close();
  fs.rmSync(root, { recursive: true, force: true });
  const failed = results.filter((entry) => !entry.ok);
  console.log(`${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
