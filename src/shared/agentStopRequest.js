// How the Local Agent on Windows is asked to stop, so it can save and stop its
// servers first. Windows has no SIGTERM: ending the startup task, taskkill and
// child.kill() all end the Agent at once, and its servers with it.
//
// The Agent records its process in the config folder while it runs and watches
// for a request naming that process. Only someone who can write this user's
// config folder can ask, and they can already read the Agent's settings there.
// windows/install-agent-task.ps1 and AnxHost Setup use the same two files, so
// keep the names and fields in step with them.

const fs = require("fs");
const path = require("path");

const AGENT_PROCESS_RECORD = "agent-process.json";
const AGENT_STOP_REQUEST = "agent-stop-request.json";
const WATCH_INTERVAL_MS = 1000;
// The Agent takes the request within one interval; a busy PC gets more.
const ACKNOWLEDGE_TIMEOUT_MS = 10000;
// Longer than the Agent's own forced exit (its servers' 60 s ceiling plus 20 s).
const STOP_TIMEOUT_MS = 90000;

function readJson(filePath) {
  try { return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^﻿/, "")); } catch { return null; }
}

function writeJson(filePath, value) {
  const temporary = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value)}\n`, { mode: 0o600 });
  fs.renameSync(temporary, filePath);
}

// Agent side. Returns { finish(outcome), dispose() }.
function watchForStopRequest({ configDir, onStop, pid = process.pid, executable = process.execPath, intervalMs = WATCH_INTERVAL_MS }) {
  const recordPath = path.join(configDir, AGENT_PROCESS_RECORD);
  const requestPath = path.join(configDir, AGENT_STOP_REQUEST);
  const record = { pid, executable, startedAt: new Date().toISOString(), stopped: false };
  // A request left for an earlier Agent must not stop this one.
  fs.rmSync(requestPath, { force: true });
  writeJson(recordPath, record);
  const timer = setInterval(() => {
    if (!fs.existsSync(requestPath)) return;
    const request = readJson(requestPath);
    // Half-written, or for another process: the requester removes its own file.
    if (Number(request?.pid) !== pid) return;
    clearInterval(timer);
    // Removing the request tells the requester that this Agent took it.
    try { fs.rmSync(requestPath, { force: true }); } catch {}
    onStop();
  }, intervalMs);
  timer.unref?.();
  return {
    dispose: () => clearInterval(timer),
    // Left behind so the requester can say what happened to the servers.
    finish: (outcome = {}) => {
      clearInterval(timer);
      try {
        writeJson(recordPath, { ...record, stopped: true, servers: Number(outcome.stopped || 0) + Number(outcome.forced || 0), failed: Number(outcome.forced || 0) });
      } catch {}
    },
  };
}

function isProcessAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error?.code === "EPERM"; }
}

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Requester side. Never throws and never ends a process: when this returns
// stopped: false, the caller falls back to ending the Agent.
async function requestAgentStop({ configDir, executable = null, acknowledgeTimeoutMs = ACKNOWLEDGE_TIMEOUT_MS, stopTimeoutMs = STOP_TIMEOUT_MS, pollMs = 250, isAlive = isProcessAlive }) {
  const recordPath = path.join(configDir, AGENT_PROCESS_RECORD);
  const requestPath = path.join(configDir, AGENT_STOP_REQUEST);
  const record = readJson(recordPath);
  const pid = Number(record?.pid);
  if (!Number.isInteger(pid) || pid <= 0 || record.stopped === true || !isAlive(pid)) return { stopped: false, reason: "no-agent" };
  // Two installations can share a config folder; only stop this one's Agent.
  if (executable && path.resolve(String(record.executable || "")).toLowerCase() !== path.resolve(executable).toLowerCase()) return { stopped: false, reason: "other-installation" };
  try {
    writeJson(requestPath, { pid, requestedAt: new Date().toISOString() });
  } catch (error) {
    return { stopped: false, reason: "request-failed", code: error?.code || null };
  }
  const acknowledgeBy = Date.now() + acknowledgeTimeoutMs;
  while (fs.existsSync(requestPath) && isAlive(pid)) {
    if (Date.now() >= acknowledgeBy) {
      try { fs.rmSync(requestPath, { force: true }); } catch {}
      return { stopped: false, reason: "not-acknowledged", pid };
    }
    await sleepMs(pollMs);
  }
  const stopBy = Date.now() + stopTimeoutMs;
  while (isAlive(pid)) {
    if (Date.now() >= stopBy) return { stopped: false, reason: "still-running", pid };
    await sleepMs(pollMs);
  }
  try { fs.rmSync(requestPath, { force: true }); } catch {}
  const outcome = readJson(recordPath);
  const reported = outcome?.stopped === true && Number(outcome.pid) === pid;
  return { stopped: true, pid, servers: reported ? Number(outcome.servers || 0) : null, failed: reported ? Number(outcome.failed || 0) : null };
}

module.exports = { AGENT_PROCESS_RECORD, AGENT_STOP_REQUEST, requestAgentStop, watchForStopRequest };
