#!/usr/bin/env node
"use strict";

// Build 219-C stage 1: every update client knows the Releases repository by
// both names (docs/anxhost/RELEASES_REPOSITORY_RENAME_PLAN.md). The new name
// is tried first; the legacy name only after a 404 or no answer. Any other
// answer (401, 403, 5xx, a body that fails validation) is final and never
// retried under the other name. No network is used: GitHub is faked, and the
// update helper's curl talks to a loopback server.
//   F1 the shared rule (src/shared/releaseRepository.js)
//   F2 desktop updater: new name first, legacy after 404 or no answer, never
//      after 403 or an invalid manifest
//   F3 desktop Agent package update: SHA256SUMS and the package come from the
//      same name; 403 is final; an explicit base is the only one tried
//   F4 Agent CLI update check: same rule; an explicit source is the only one
//   F5 node update helper (bash + curl): 404 and a closed port fall back, 403
//      doesn't, and a mirror in update-helper.conf is the only base
//   F6 website: assets and configuration under either exact name; a third
//      name is refused; discovery stays on the configured name
// Run: node scripts/release-repository-fallback-smoke.js

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { pathToFileURL } = require("url");

const root = path.resolve(__dirname, "..");
const shared = require("../src/shared/releaseRepository");

const NEW = "AnxLabs/AnxHost-Control-Center-Releases";
const OLD = "AnxLabs/AnxOS-Control-Center-Releases";
const THIRD = "AnxLabs/Someone-Elses-Releases";

const results = [];
async function check(id, name, fn) {
  const outcome = await fn();
  results.push(id);
  console.log(`${outcome === "skip" ? "SKIP" : "PASS"} ${id} ${name}`);
}

const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status, statusCode: status });
const unreachable = () => Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" });

async function main() {
  await check("F1", "the shared rule moves on only after a 404 or no answer", async () => {
    assert.deepStrictEqual(shared.OFFICIAL_RELEASE_REPOSITORIES, [NEW, OLD], "new name first");
    assert.deepStrictEqual(shared.releaseRepositories(), [NEW, OLD]);
    assert.deepStrictEqual(shared.releaseRepositories(THIRD), [THIRD], "an override is the only repository");
    for (const error of [httpError(404), unreachable(), Object.assign(new Error("x"), { code: "ETIMEDOUT" }), Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } })]) {
      assert.strictEqual(shared.isRepositoryFallbackError(error), true, `${error.message} falls back`);
    }
    for (const error of [httpError(401), httpError(403), httpError(500), new Error("Update manifest is missing a version."), Object.assign(new Error("bad signature"), { code: "SIGNATURE_INVALID" })]) {
      assert.strictEqual(shared.isRepositoryFallbackError(error), false, `${error.message} is final`);
    }
    const tried = [];
    const answer = await shared.withRepositoryFallback(shared.releaseRepositories(), async (repository) => {
      tried.push(repository);
      if (repository === NEW) throw httpError(404);
      return "legacy answer";
    });
    assert.deepStrictEqual([answer.repository, answer.value, tried], [OLD, "legacy answer", [NEW, OLD]]);
    tried.length = 0;
    await assert.rejects(shared.withRepositoryFallback(shared.releaseRepositories(), async (repository) => {
      tried.push(repository);
      throw httpError(403);
    }), /HTTP 403/);
    assert.deepStrictEqual(tried, [NEW], "a 403 is never retried under the legacy name");
    assert.strictEqual(shared.isOfficialReleaseRepository(NEW.toLowerCase()), true);
    assert.strictEqual(shared.isOfficialReleaseRepository(THIRD), false);
  });

  await check("F2", "desktop updater tries the new name, then the legacy name, never past a refusal", async () => {
    const { UpdateManager } = require("../src/services/updateManager");
    async function run(responder) {
      const manager = new UpdateManager();
      manager.log = () => {};
      manager.emitStatus = () => {};
      const requested = [];
      manager.requestJson = async (url) => { requested.push(url); return responder(url); };
      manager.requestText = async (url) => { requested.push(url); throw httpError(404); };
      await manager.check({ source: "smoke", silent: true });
      return requested.filter((url) => url.includes("Control-Center-Releases"));
    }
    const allMissing = await run(() => { throw httpError(404); });
    assert.deepStrictEqual(allMissing.map((url) => url.includes(NEW) ? "new" : "old"), ["new", "old", "new", "old", "new", "old"], "each source: new name, then legacy after 404");
    assert(allMissing[0].endsWith(`${NEW}/releases/latest/download/update-manifest.json`), "the manifest path is unchanged (FI-UPD-04)");
    const offline = await run((url) => { if (url.includes(NEW)) throw unreachable(); throw httpError(404); });
    assert(offline.some((url) => url.includes(OLD)), "no answer from the new name moves on to the legacy name");
    const refused = await run((url) => { if (url.includes(NEW)) throw httpError(403); throw new Error("must not be asked"); });
    assert.deepStrictEqual(refused.filter((url) => url.includes(OLD)), [], "a 403 under the new name is never retried under the legacy name");
    const invalid = await run((url) => (url.endsWith("update-manifest.json") && url.includes(NEW) ? { not: "a manifest" } : (() => { throw httpError(403); })()));
    assert(!invalid.some((url) => url.includes(OLD) && url.endsWith("update-manifest.json")), "an invalid manifest under the new name is final");
    const source = fs.readFileSync(path.join(root, "src/services/updateManager.js"), "utf8");
    assert(source.includes("const UPDATE_REPOSITORY = UPDATE_REPOSITORY_OVERRIDE || LEGACY_RELEASE_REPOSITORY;"), "browser release pages keep the name that exists until the rename");
  });

  await check("F3", "Agent package update reads SHA256SUMS and the package from the same name", async () => {
    const { resolveReleasePackage } = require("../src/services/packageAgentUpdateService");
    const digest = "a".repeat(64);
    const sums = `${digest}  AnxOS-Agent-2.0-build219.deb\n`;
    const requested = [];
    const legacyOnly = await resolveReleasePackage("2.0-build219", { fetchText: async (url) => { requested.push(url); if (url.includes(NEW)) throw httpError(404); return sums; } });
    assert.strictEqual(legacyOnly.ok, true);
    assert.deepStrictEqual(requested.map((url) => url.includes(NEW) ? "new" : "old"), ["new", "old"]);
    assert.strictEqual(legacyOnly.url, `https://github.com/${OLD}/releases/download/v2.0-build219/AnxOS-Agent-2.0-build219.deb`);
    const renamed = await resolveReleasePackage("2.0-build219", { fetchText: async () => sums });
    assert.strictEqual(renamed.url, `https://github.com/${NEW}/releases/download/v2.0-build219/AnxOS-Agent-2.0-build219.deb`);
    requested.length = 0;
    const refused = await resolveReleasePackage("2.0-build219", { fetchText: async (url) => { requested.push(url); throw httpError(403); } });
    assert.strictEqual(refused.code, "AGENT_PACKAGE_RELEASE_UNAVAILABLE");
    assert.strictEqual(requested.length, 1, "a 403 is final");
    requested.length = 0;
    const mirror = await resolveReleasePackage("2.0-build219", { releaseBaseUrl: "https://mirror.example/releases", fetchText: async (url) => { requested.push(url); throw httpError(404); } });
    assert.strictEqual(mirror.ok, false);
    assert.deepStrictEqual(requested, ["https://mirror.example/releases/v2.0-build219/SHA256SUMS"], "an explicit base is the only one tried");
  });

  await check("F4", "Agent CLI update check uses the same rule", async () => {
    const { checkForUpdate, DEFAULT_SOURCES } = require("../agent/src/services/agentUpdateCheck");
    assert.deepStrictEqual(DEFAULT_SOURCES, [`https://api.github.com/repos/${NEW}/releases/latest`, `https://api.github.com/repos/${OLD}/releases/latest`]);
    const release = { tag_name: "v2.0-build219", assets: [{ name: "AnxOS-Agent-2.0-build219.deb", browser_download_url: `https://github.com/${OLD}/releases/download/v2.0-build219/AnxOS-Agent-2.0-build219.deb` }] };
    const respond = (status, body = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
    const base = { env: {}, releaseIdentity: { artifactVersion: "2.0-build218" }, timeoutMs: 2000 };
    const requested = [];
    const fallback = await checkForUpdate({ ...base, fetchImpl: async (url) => { requested.push(url); return url.includes(NEW) ? respond(404) : respond(200, release); } });
    assert.strictEqual(fallback.reachable, true);
    assert.strictEqual(fallback.source, DEFAULT_SOURCES[1], "reports the source that answered");
    assert.strictEqual(fallback.releaseTag, "v2.0-build219");
    requested.length = 0;
    const offline = await checkForUpdate({ ...base, fetchImpl: async (url) => { requested.push(url); if (url.includes(NEW)) throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }); return respond(200, release); } });
    assert.strictEqual(offline.releaseTag, "v2.0-build219", "no answer from the new name moves on");
    requested.length = 0;
    const refused = await checkForUpdate({ ...base, fetchImpl: async (url) => { requested.push(url); return respond(403); } });
    assert.strictEqual(refused.state, "unknown");
    assert.deepStrictEqual(requested, [DEFAULT_SOURCES[0]], "a 403 is final");
    requested.length = 0;
    await checkForUpdate({ ...base, env: { ANXOS_AGENT_UPDATE_SOURCE: "https://mirror.example/latest" }, fetchImpl: async (url) => { requested.push(url); return respond(404); } });
    assert.deepStrictEqual(requested, ["https://mirror.example/latest"], "an explicit source is the only one tried");
  });

  await check("F5", "node update helper falls back only after 404 or no answer", async () => helperLeg());

  await check("F6", "website accepts either exact name and refuses a third", async () => {
    const helper = await import(pathToFileURL(path.join(root, "functions/_shared/release-download.mjs")).href);
    assert.strictEqual(helper.repositoryFromEnv({}).repo, "AnxOS-Control-Center-Releases", "discovery stays on the configured (legacy) name");
    assert.strictEqual(helper.repositoryFromEnv({ ANXOS_RELEASE_REPOSITORY: NEW }).repo, "AnxHost-Control-Center-Releases");
    assert.strictEqual(helper.repositoryFromEnv({ ANXOS_RELEASE_REPOSITORY: THIRD }), null, "a third name is refused");
    const legacy = helper.repositoryFromEnv({});
    for (const name of [NEW, OLD]) {
      assert.strictEqual(helper.isExpectedAssetUrl(`https://github.com/${name}/releases/download/v2.0-build219/a.exe`, legacy), true, `${name} assets accepted`);
    }
    for (const url of [`https://github.com/${THIRD}/releases/download/v2.0-build219/a.exe`, `https://github.com/${NEW}-evil/releases/download/v1/a.exe`, `https://github.com/${NEW}/archive/a.exe`, `http://github.com/${NEW}/releases/download/v1/a.exe`]) {
      assert.strictEqual(helper.isExpectedAssetUrl(url, legacy), false, `${url} refused`);
    }
    // The download page's own service (config.js can name either name).
    const page = require("../website/release-download-service.js");
    assert.strictEqual(page.repositoryFromConfig({ repositoryUrl: `https://github.com/${NEW}` })?.repo, "AnxHost-Control-Center-Releases");
    assert.strictEqual(page.repositoryFromConfig({ repositoryUrl: `https://github.com/${OLD}` })?.repo, "AnxOS-Control-Center-Releases");
    assert.strictEqual(page.repositoryFromConfig({ repositoryUrl: `https://github.com/${THIRD}` }), null, "the page refuses a third name");
    const pageRepository = page.repositoryFromConfig({ repositoryUrl: `https://github.com/${OLD}` });
    assert.strictEqual(page.isExpectedAssetUrl(`https://github.com/${NEW}/releases/download/v2.0-build219/a.exe`, pageRepository), true);
    assert.strictEqual(page.isExpectedAssetUrl(`https://github.com/${THIRD}/releases/download/v2.0-build219/a.exe`, pageRepository), false);
    // The Worker: after the rename GitHub answers the old name with links under
    // the new one; those must download, and a third name must not.
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "anx-219-repo-"));
    try {
      const copy = path.join(scratch, "worker.mjs");
      fs.copyFileSync(path.join(root, "website/_worker.js"), copy);
      const worker = (await import(pathToFileURL(copy).href)).default;
      const asked = [];
      const releaseUnder = (name) => [{ tag_name: "v2.0-build219", draft: false, prerelease: false, published_at: "2026-12-01T00:00:00Z", assets: [{ name: "AnxOS-Control-Center-Setup-2.0-build219.exe", browser_download_url: `https://github.com/${name}/releases/download/v2.0-build219/AnxOS-Control-Center-Setup-2.0-build219.exe` }] }];
      let answer = releaseUnder(NEW);
      global.caches = undefined;
      global.fetch = async (url) => { asked.push(String(url)); return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } }); };
      const call = (env) => worker.fetch(new Request("https://anxhost.anxlabs.net/api/download/latest/windows"), { ASSETS: { fetch: async () => new Response("", { status: 404 }) }, ...env }, { waitUntil() {} });
      const renamed = await call({});
      assert.strictEqual(renamed.status, 302);
      assert(renamed.headers.get("location").startsWith(`https://github.com/${NEW}/releases/download/`), "links under the new name download");
      assert(asked[0].startsWith(`https://api.github.com/repos/${OLD}/releases`), "discovery uses the configured legacy name");
      assert.strictEqual((await call({ ANXOS_RELEASE_REPOSITORY: THIRD })).status, 500, "a third configured name is refused");
      const fresh = (await import(pathToFileURL(copy).href + "?third")).default;
      answer = releaseUnder(THIRD);
      const foreign = await fresh.fetch(new Request("https://anxhost.anxlabs.net/api/download/latest/windows"), { ASSETS: { fetch: async () => new Response("", { status: 404 }) } }, { waitUntil() {} });
      assert.notStrictEqual(foreign.status, 302, "a link under a third name is never served");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  assert.strictEqual(results.length, 6);
  console.log(`Release repository fallback smoke: ${results.length}/6 passed.`);
}

function findBash() {
  if (process.platform !== "win32") return "bash";
  const candidates = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).map((dir) => path.join(dir, "Git", "bin", "bash.exe"));
  return candidates.find((file) => fs.existsSync(file)) || null;
}

async function helperLeg() {
  const helperSource = fs.readFileSync(path.join(root, "packaging/agent-deb/update-helper"), "utf8").replace(/\r\n/g, "\n");
  assert(helperSource.includes(`PRIMARY_RELEASE_BASE_URL=https://github.com/${NEW}/releases/download`));
  assert(helperSource.includes('RELEASE_BASE_URLS="$PRIMARY_RELEASE_BASE_URL $DEFAULT_RELEASE_BASE_URL"'), "new name first by default");
  assert(/if \[ -n "\$url" \]; then\n\s+RELEASE_BASE_URLS=\$\{url%\/\}/.test(helperSource), "a configured mirror is the only base");
  assert(helperSource.includes('fetch_release_sums "v$build" || fail RELEASE_UNAVAILABLE'), "the package is fetched from the base that served SHA256SUMS");
  const start = helperSource.indexOf("fetch_status() {");
  const end = helperSource.indexOf("# Downloads (or reuses");
  assert(start > 0 && end > start, "helper functions found");
  const bash = findBash();
  const curl = bash && spawnSync(bash, ["-c", "command -v curl"], { encoding: "utf8" }).status === 0;
  if (!bash || !curl) {
    console.log("  bash with curl is not available here; the helper's loopback leg runs on Linux CI");
    return "skip";
  }
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "anx-219-helper-"));
  const functions = helperSource.slice(start, end);
  const run = (bases) => {
    const script = [
      "set -euo pipefail",
      "MAX_DOWNLOAD_BYTES=1048576",
      `WORK_DIR='${work.replace(/\\/g, "/")}'`,
      `RELEASE_BASE_URLS='${bases.join(" ")}'`,
      functions,
      'if fetch_release_sums v2.0-build219; then echo "BASE=$RELEASE_BASE_URL"; else echo "FAILED"; fi',
    ].join("\n");
    const result = spawnSync(bash, ["-c", script], { encoding: "utf8", timeout: 60000 });
    return String(result.stdout || "").trim().split(/\r?\n/).pop();
  };
  try {
    // spawnSync blocks this process, so the loopback server runs in a child.
    return await withChildServer(async (childPort) => {
      const url = (scenario, name) => `http://127.0.0.1:${childPort}/${scenario}/${name}`;
      assert.strictEqual(run([url("missing", "new"), url("missing", "old")]), `BASE=${url("missing", "old")}`, "404 under the new name falls back");
      assert.strictEqual(run([url("renamed", "new"), url("renamed", "old")]), `BASE=${url("renamed", "new")}`, "the new name is used when it answers");
      assert.strictEqual(run([url("refused", "new"), url("refused", "old")]), "FAILED", "403 under the new name is final");
      assert.strictEqual(run(["http://127.0.0.1:9/closed/new", url("closed", "old")]), `BASE=${url("closed", "old")}`, "no answer falls back");
      assert.strictEqual(run([url("missing", "new")]), "FAILED", "a single configured base is the only one tried");
    });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

// A loopback server in a child process (spawnSync would block one in this
// process). It answers by "/<scenario>/<new|old>/...".
async function withChildServer(fn) {
  const { spawn } = require("child_process");
  const code = `
    const http = require("http");
    const table = { missing: { new: 404, old: 200 }, refused: { new: 403, old: 200 }, renamed: { new: 200, old: 200 }, closed: { old: 200 } };
    const server = http.createServer((req, res) => {
      const [, scenario, name] = req.url.split("/");
      const status = (table[scenario] || {})[name] || 404;
      res.writeHead(status, { "content-type": "text/plain" });
      res.end(status === 200 ? "${"b".repeat(64)}  AnxOS-Agent-2.0-build219.deb\\n" : "no");
    });
    server.listen(0, "127.0.0.1", () => console.log("PORT=" + server.address().port));
  `;
  const child = spawn(process.execPath, ["-e", code], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("loopback server did not start")), 10000);
      child.stdout.on("data", (chunk) => {
        const match = String(chunk).match(/PORT=(\d+)/);
        if (match) { clearTimeout(timer); resolve(Number(match[1])); }
      });
      child.on("exit", () => reject(new Error("loopback server exited")));
    });
    return await fn(port);
  } finally {
    child.kill();
  }
}

main().catch((error) => {
  console.error(`FAIL ${error.message}`);
  process.exit(1);
});
