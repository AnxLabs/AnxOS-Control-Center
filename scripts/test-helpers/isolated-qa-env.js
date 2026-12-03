const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { isolateLocalAgentDiscovery } = require("../../test-helpers/pin-agent-roots");

const GUARD = path.join(__dirname, "..", "..", "test-helpers", "forbid-real-local-agent.js");

// Requests that come from a known product defect, not from a test. They are
// still refused and printed, but do not fail the suite. Remove an entry when
// the product is fixed.
const KNOWN_PRODUCT_CALLERS = [
  // "This PC" as a Marketplace target: the disk check asks the default Agent
  // address instead of reading this PC's own disk (older than Build 219).
  "assertProviderInstallDiskSpace",
];

// Every app a suite launches from this checkout also loads the guard that
// refuses connections to the real Local Agent's port (127.0.0.1:47131), so a
// leak never reaches it. The suite never sees the app's exit code, so the
// guard writes to a log, and the suite fails at exit if the log holds a
// refusal or shows that the guard never loaded. This works on CI too, where
// no Agent runs. Playwright removes NODE_OPTIONS before it starts Electron, so
// the guard goes in as "-r", like Playwright's own loader. A packaged app
// (executablePath) does not accept "-r" and runs without the guard.
let guardLog = "";
let guardedLaunches = 0;

function readGuardLog() {
  try { return fs.readFileSync(guardLog, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)); } catch { return []; }
}

function reportGuard() {
  const entries = readGuardLog();
  try { fs.rmSync(guardLog, { force: true }); } catch {}
  const refusals = entries.filter((entry) => entry.target).map((entry) => {
    const frames = (entry.stack || []).filter((frame) => !/node:|<anonymous>/.test(frame));
    return { known: frames.some((frame) => KNOWN_PRODUCT_CALLERS.some((name) => frame.includes(`${name} `))), caller: frames.slice(0, 5).join("\n    ") };
  });
  const print = (title, list) => {
    if (list.length) process.stderr.write(`\n[forbid-real-local-agent] ${title} (${list.length}, refused):\n  ${[...new Set(list.map((entry) => entry.caller))].join("\n  ")}\n`);
  };
  const leaks = refusals.filter((entry) => !entry.known);
  print("known product defect reached for the real Local Agent", refusals.filter((entry) => entry.known));
  print("FAIL: the app under test tried to reach the real Local Agent", leaks);
  const unguarded = guardedLaunches - entries.filter((entry) => entry.loaded).length;
  if (unguarded > 0) process.stderr.write(`\n[forbid-real-local-agent] FAIL: ${unguarded} app launch(es) ran without the guard.\n`);
  if (leaks.length || unguarded > 0) process.exitCode = 1;
}

function installRealAgentGuard() {
  if (guardLog) return guardLog;
  const { _electron: electron } = require("playwright-core");
  guardLog = path.join(os.tmpdir(), `anx-real-agent-guard-${process.pid}-${Date.now()}.jsonl`);
  const launch = electron.launch.bind(electron);
  electron.launch = async (options = {}) => {
    if (options.executablePath) return launch(options);
    const app = await launch({ ...options, args: ["-r", GUARD, ...(options.args || [])] });
    guardedLaunches += 1;
    return app;
  };
  process.on("exit", reportGuard);
  return guardLog;
}

// { freshAgentConfig: true } leaves agent.json for the app to create, for a
// suite that tests the very first start. Its default address is the real
// Local Agent's, so such a suite must not test that connection.
function createIsolatedQaEnv(prefix = "anx-qa-", { freshAgentConfig = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const configDir = path.join(root, "config");
  const logDir = path.join(root, "logs");
  const tempDir = path.join(root, "tmp");
  fs.mkdirSync(configDir, { recursive: true });
  fs.mkdirSync(logDir, { recursive: true });
  fs.mkdirSync(tempDir, { recursive: true });

  // AGENT_URL below covers the default route only. Local Agent discovery reads
  // its port from the config folder and falls back to 47131 without one.
  // A suite that needs its own runtime config overwrites this file.
  isolateLocalAgentDiscovery(configDir);

  // Startup and several buttons test the address saved in agent.json. This is
  // the file the app would create (agentClient's getDefaultAgentSettings), with
  // a closed port for its address. A suite that writes its own replaces it.
  if (!freshAgentConfig) {
    fs.writeFileSync(path.join(configDir, "agent.json"), `${JSON.stringify({ schemaVersion: 1, backendMode: "local", agentUrl: "http://127.0.0.1:9", agentToken: crypto.randomBytes(32).toString("hex") }, null, 2)}\n`);
  }

  return {
    root,
    configDir,
    logDir,
    tempDir,
    env: {
      ANXHUB_CONFIG_DIR: configDir,
      ANXOS_CONFIG_DIR: configDir,
      ANXOS_QA_CONFIG_DIR: configDir,
      ANXOS_LOG_DIR: logDir,
      ANXHUB_AGENT_CONFIG_PATH: path.join(configDir, "agent.json"),
      // Without this the QA app falls back to http://127.0.0.1:47131, which is the
      // developer's real Local Agent: every QA run sent it requests (stats,
      // backups, firewall-rule writes) that were refused only for lack of a token.
      // Port 9 (discard) on loopback is closed, so the default route fails fast.
      // A test that starts its own Agent still sets its own node URL.
      AGENT_URL: "http://127.0.0.1:9",
      ANXOS_REAL_AGENT_GUARD_LOG: installRealAgentGuard(),
      TMP: tempDir,
      TEMP: tempDir,
      TMPDIR: tempDir,
    },
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

module.exports = { createIsolatedQaEnv };
