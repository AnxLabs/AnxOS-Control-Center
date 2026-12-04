#!/usr/bin/env node
"use strict";

// Stopping the Local Agent on Windows lets its servers save first. Windows has
// no SIGTERM: ending the startup task, taskkill and kill() end the Agent and its
// servers at once. The developer's real Agent had started 134 times and never
// logged one shutdown, while AnxHost Setup said "servers saved and stopped".
//   G1 ending the Agent's process loses what its server had not saved (the
//      reason for this mechanism; Windows only, where every stop did that)
//   G2 a stop request makes a real Agent stop its server through the server's
//      own save-and-stop command, then exit with code 0 and say how many
//   G3 a request for another process, or one left from before, stops nothing
//   G4 an Agent that can't be asked is reported, never waited on for long, and
//      another installation's Agent is never asked
//   G5 Agent Control's Stop asks first and doesn't end the startup task
//   G6 the startup-task script's own copy of the request works on a real Agent
//      (Windows only; its functions run with a temporary config folder, so no
//      task or other process is looked at)
// Run: node scripts/agent-graceful-stop-smoke.js

const assert = require("assert");
const childProcess = require("child_process");
const fs = require("fs");
const net = require("net");
const path = require("path");
const { pinAgentRoots } = require("../test-helpers/pin-agent-roots");
const { waitForAgentReady } = require("./test-helpers/agent-readiness");
const { allowlistedCommand } = require("./test-helpers/allowlisted-executable");

const ROOT = path.resolve(__dirname, "..");
const smokeRoot = pinAgentRoots("anx-agent-graceful-stop-");
const configDir = process.env.ANXHUB_CONFIG_DIR;
const instanceRoot = process.env.AGENT_INSTANCE_ROOT;
const logDir = path.join(smokeRoot, "logs");
const windows = process.platform === "win32";
const TOKEN = `anxos_${"s".repeat(40)}`;
const { AGENT_PROCESS_RECORD, AGENT_STOP_REQUEST, requestAgentStop } = require("../src/shared/agentStopRequest");
const recordPath = path.join(configDir, AGENT_PROCESS_RECORD);
const requestPath = path.join(configDir, AGENT_STOP_REQUEST);
const spawn = childProcess.spawn;
const children = new Set();

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

async function startAgent() {
  const port = await freePort();
  for (const dir of [configDir, instanceRoot, logDir, path.join(smokeRoot, "backups")]) fs.mkdirSync(dir, { recursive: true });
  // Once: the Agent migrates this file and refuses one put back afterwards.
  if (!fs.existsSync(path.join(configDir, "agent.json"))) fs.writeFileSync(path.join(configDir, "agent.json"), JSON.stringify({ backendMode: "agent", agentUrl: `http://127.0.0.1:${port}`, agentToken: TOKEN }));
  const env = { ...process.env, ANXHUB_AGENT_CONFIG_PATH: path.join(configDir, "agent.json"), AGENT_ENROLLMENT_PATH: path.join(configDir, "enrollment.json"), AGENT_IDENTITY_PATH: path.join(smokeRoot, "device-identity.json"), AGENT_HOST: "127.0.0.1", AGENT_PORT: String(port), AGENT_BACKUP_ROOT: path.join(smokeRoot, "backups"), ANXOS_LOG_DIR: logDir, ANXOS_TEST_STOP_REQUESTS: "1" };
  delete env.AGENT_URL;
  delete env.ANXOS_AGENT_RUNTIME_CONFIG;
  const child = spawn(process.execPath, [path.join(ROOT, "agent", "src", "server.js")], { cwd: path.join(ROOT, "agent"), env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  children.add(child);
  child.exited = new Promise((resolve) => child.once("exit", (code, signal) => { children.delete(child); resolve({ code, signal }); }));
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  const url = `http://127.0.0.1:${port}`;
  await waitForAgentReady({ label: "graceful stop Agent", child, stderr: () => output, probe: async () => (await fetch(`${url}/api/v1/health`)).ok });
  const api = async (method, route, body) => {
    const response = await fetch(`${url}${route}`, { method, headers: { "x-agent-token": TOKEN, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  return { child, api, port };
}

// A stand-in Minecraft server: it writes saved.txt only when it is told to stop.
async function startServer(api, id) {
  const fixture = allowlistedCommand({
    nodeScript: "console.log('Done (0.1s)! For help, type help');process.stdin.on('data',(c)=>{if(/stop/.test(String(c)))setTimeout(()=>{require('fs').writeFileSync('saved.txt','saved');process.exit(0)},400)});setInterval(()=>{},1000)",
    shellScript: "echo 'Done (0.1s)! For help, type help'; while read line; do if [ \"$line\" = stop ]; then sleep 1; echo saved > saved.txt; exit 0; fi; done",
  });
  const created = await api("POST", "/api/v1/instances", { id, displayName: "Minecraft Paper", type: "custom-command", tags: ["minecraft"], gameFamily: "minecraft", executable: fixture.executable, args: fixture.args, workingDirectory: "data", restartPolicy: "never", startupTimeoutMs: 20000, shutdownTimeoutMs: 15000 });
  assert.strictEqual(created.status, 201, JSON.stringify(created.body));
  assert.strictEqual((await api("POST", `/api/v1/instances/${id}/start`, {})).status, 200);
  const deadline = Date.now() + 60000;
  for (;;) {
    const { body } = await api("GET", `/api/v1/instances/${id}/status`);
    if (body?.instance?.healthy === true) break;
    assert(Date.now() < deadline, `the server never became healthy: ${JSON.stringify(body)}`);
    await wait(300);
  }
  return path.join(instanceRoot, id, "data", "saved.txt");
}

async function main() {
  // G1
  if (windows) {
    const agent = await startAgent();
    const saved = await startServer(agent.api, "ended");
    agent.child.kill("SIGTERM");
    await agent.child.exited;
    await wait(1500);
    assert(!fs.existsSync(saved), "ending the Agent gives its server no chance to save");
    console.log("PASS G1 ending the Agent's process ends its server without saving");
  } else {
    console.log("SKIP G1 (Windows only: elsewhere SIGTERM asks)");
  }

  // G3 (request left for an earlier Agent, then one for another process)
  fs.writeFileSync(requestPath, JSON.stringify({ pid: 4 }));
  const agent = await startAgent();
  assert(!fs.existsSync(requestPath), "an earlier request is removed at start");
  const record = JSON.parse(fs.readFileSync(recordPath, "utf8"));
  assert.strictEqual(record.pid, agent.child.pid, "the Agent records its process");
  fs.writeFileSync(requestPath, JSON.stringify({ pid: process.pid }));
  await wait(2500);
  assert.strictEqual(agent.child.exitCode, null, "a request for another process does not stop this Agent");
  fs.rmSync(requestPath);
  console.log("PASS G3 a request for another process, or an old one, stops nothing");

  // G4
  assert.strictEqual((await requestAgentStop({ configDir, executable: path.join(smokeRoot, "Other", "AnxOS Control Center.exe") })).reason, "other-installation");
  assert(!fs.existsSync(requestPath), "another installation's Agent is never asked");
  const silent = path.join(smokeRoot, "silent");
  fs.mkdirSync(silent);
  assert.strictEqual((await requestAgentStop({ configDir: silent })).reason, "no-agent", "an older Agent leaves no record");
  fs.writeFileSync(path.join(silent, AGENT_PROCESS_RECORD), JSON.stringify({ pid: process.pid, executable: process.execPath }));
  const unanswered = await requestAgentStop({ configDir: silent, acknowledgeTimeoutMs: 600 });
  assert.deepStrictEqual([unanswered.stopped, unanswered.reason], [false, "not-acknowledged"]);
  assert(!fs.existsSync(path.join(silent, AGENT_STOP_REQUEST)), "an unanswered request is taken back");
  console.log("PASS G4 an Agent that can't be asked is reported quickly");

  // G2
  const saved = await startServer(agent.api, "asked");
  const result = await requestAgentStop({ configDir, executable: process.execPath });
  assert.strictEqual(result.stopped, true, JSON.stringify(result));
  assert.deepStrictEqual([result.servers, result.failed], [1, 0], "the Agent says how many servers it stopped");
  assert.strictEqual(fs.readFileSync(saved, "utf8").trim(), "saved", "the server was told to stop and saved");
  assert.strictEqual((await agent.child.exited).code, 0, "exit code 0, so the startup task is not restarted");
  console.log("PASS G2 a stop request saves and stops the server, then the Agent exits");

  // G5: Windows is faked around the real Agent; nothing on this PC is looked at.
  {
    const running = await startAgent();
    const controlSaved = await startServer(running.api, "from-app");
    const calls = [];
    const execFile = childProcess.execFile;
    const platform = Object.getOwnPropertyDescriptor(process, "platform");
    childProcess.execFile = (command, args, options, callback) => {
      const name = path.basename(String(command)).toLowerCase();
      calls.push([name, ...(args || [])]);
      const inspection = (args || []).join(" ").includes("Get-ScheduledTask");
      const stdout = inspection ? JSON.stringify({ found: true, taskName: "AnxOSAgent", taskPath: "\\", legacyTaskNames: [], actions: [{ execute: process.execPath, arguments: "--agent", workingDirectory: path.dirname(process.execPath) }], principal: { userId: "TEST\\User", logonType: "Interactive", runLevel: "Highest" }, triggers: [{ type: "MSFT_TaskLogonTrigger", userId: "TEST\\User", enabled: true }], settings: { enabled: true, startWhenAvailable: true, allowStartOnBatteries: true, stopOnBatteryTransition: false, multipleInstances: "IgnoreNew" }, state: "Running" }) : "";
      setImmediate(() => (typeof options === "function" ? options : callback)?.(inspection || name === "schtasks.exe" || name === "netstat.exe" ? null : Object.assign(new Error("not in this test"), { code: "ENOENT" }), stdout, ""));
      return { pid: 0, kill() {}, on() {}, once() {} };
    };
    Object.defineProperty(process, "platform", { value: "win32" });
    process.env.USERDOMAIN = "TEST";
    process.env.USERNAME = "User";
    process.env.ANXOS_LOG_DIR = logDir;
    try {
      const control = require("../src/services/agentControlService");
      control.saveConfig({ name: "Graceful Stop Smoke", host: "127.0.0.1", port: running.port, allowedFolders: [smokeRoot], restartPolicy: "never" });
      await control.stop();
    } finally {
      Object.defineProperty(process, "platform", platform);
      childProcess.execFile = execFile;
    }
    assert.notStrictEqual(running.child.exitCode, null, "Stop stopped the Agent");
    assert(fs.existsSync(controlSaved), "Agent Control's Stop lets the server save");
    assert(!calls.some((call) => call[0] === "schtasks.exe" && call.includes("/End")), "the task is not ended when the Agent stopped itself");
    console.log("PASS G5 Agent Control's Stop asks first");
  }

  // G6
  if (windows) {
    const running = await startAgent();
    const scriptSaved = await startServer(running.api, "from-script");
    const script = path.join(ROOT, "windows", "install-agent-task.ps1");
    const harness = "$ErrorActionPreference='Stop';$t=$null;$e=$null;$ast=[Management.Automation.Language.Parser]::ParseFile($env:ANX_PS1,[ref]$t,[ref]$e);if($e.Count){throw $e[0].Message};$ast.FindAll({param($n)$n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -in 'Request-AgentStop','Get-AgentConfigDirectory'},$true)|ForEach-Object{. ([scriptblock]::Create($_.Extent.Text))};Request-AgentStop -ConfigDirectory $env:ANX_CFG -ExpectedExecutable 'C:\\Other\\AnxOS Control Center.exe';Request-AgentStop -ConfigDirectory $env:ANX_CFG -ExpectedExecutable $env:ANX_EXE;Get-AgentConfigDirectory -ForUser \"$env:USERDOMAIN\\$env:USERNAME\"";
    const env = { ...process.env, ANX_PS1: script, ANX_CFG: configDir, ANX_EXE: process.execPath, USERDOMAIN: require("os").hostname(), USERNAME: require("os").userInfo().username };
    delete env.PSModulePath;
    const out = await new Promise((resolve, reject) => childProcess.execFile("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", harness], { env, timeout: 120000 }, (error, stdout, stderr) => (error ? reject(new Error(`${error.message}\n${stderr}`)) : resolve(stdout.trim().split(/\r?\n/)))));
    assert.strictEqual(out[0], "none", "the script never asks another installation's Helper");
    assert.strictEqual(out[1], "graceful servers=1 failed=0", "the script reports what the Helper did");
    assert.strictEqual(out[2].toLowerCase(), path.join(process.env.APPDATA, "AnxHub", "config").toLowerCase(), "the script looks in this user's config folder");
    assert(fs.existsSync(scriptSaved), "the server saved when the script stopped the Helper");
    assert.strictEqual((await running.child.exited).code, 0);
    console.log("PASS G6 the startup-task script asks the same way");
  } else {
    console.log("SKIP G6 (Windows only: PowerShell script)");
  }
  console.log("Agent graceful stop smoke passed.");
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
}).finally(async () => {
  for (const child of children) { try { child.kill("SIGKILL"); } catch {} }
  for (const id of fs.existsSync(instanceRoot) ? fs.readdirSync(instanceRoot) : []) {
    try { const pid = Number(JSON.parse(fs.readFileSync(path.join(instanceRoot, id, "config.json"), "utf8")).pid); if (pid > 0) process.kill(pid, "SIGKILL"); } catch {}
  }
  await wait(300);
  try { fs.rmSync(smokeRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
  process.exit(process.exitCode || 0);
});
