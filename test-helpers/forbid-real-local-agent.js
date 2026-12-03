// Preload (`node -r`) for hermetic suites: 127.0.0.1:47131 is the default
// port of the developer's real Local Agent. Any connection to it from a
// hermetic suite is a leak (Build 213/214/219 lessons): it is refused here as
// if nothing listened, so the real Agent never sees it, and the process
// fails at exit naming each target. This works on CI too, where no Agent
// runs and a leak would otherwise go unnoticed.
//
// ANXOS_REAL_AGENT_GUARD_LOG=<file>: also append one JSON line when loaded
// and one per refused connection, with its stack. The real-app suites use it
// (scripts/test-helpers/isolated-qa-env.js): they never see the app's exit
// code, so they read this log and fail themselves.
const fs = require("fs");
const net = require("net");

const REAL_LOCAL_AGENT_PORT = 47131;
const LOOPBACK_HOSTS = new Set(["", "127.0.0.1", "localhost", "::1", "[::1]", "::ffff:127.0.0.1"]);
const blocked = [];
const guardLog = process.env.ANXOS_REAL_AGENT_GUARD_LOG || "";

function record(entry) {
  if (!guardLog) return;
  try { fs.appendFileSync(guardLog, `${JSON.stringify({ pid: process.pid, ...entry })}\n`); } catch {}
}

record({ loaded: true });

function connectTarget(args) {
  let first = args[0];
  if (Array.isArray(first)) first = first[0];
  if (first && typeof first === "object") return { port: Number(first.port), host: String(first.host || "") };
  return { port: Number(first), host: typeof args[1] === "string" ? args[1] : "" };
}

const originalConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connect(...args) {
  const target = connectTarget(args);
  if (target.port === REAL_LOCAL_AGENT_PORT && LOOPBACK_HOSTS.has(target.host.toLowerCase())) {
    blocked.push(`${target.host || "localhost"}:${target.port}`);
    if (guardLog) {
      // The caller sits below Node's http and net frames, past the default 10.
      const limit = Error.stackTraceLimit;
      Error.stackTraceLimit = 50;
      const refusal = new Error("refused");
      Error.stackTraceLimit = limit;
      const stack = String(refusal.stack).split("\n").slice(2).map((line) => line.trim());
      record({ target: blocked[blocked.length - 1], stack });
    }
    const error = Object.assign(new Error(`connect ECONNREFUSED ${target.host || "127.0.0.1"}:${target.port} (blocked: real Local Agent port)`), { code: "ECONNREFUSED" });
    process.nextTick(() => this.destroy(error));
    return this;
  }
  return originalConnect.apply(this, args);
};

process.on("exit", () => {
  if (!blocked.length) return;
  process.stderr.write(`\n[forbid-real-local-agent] ${blocked.length} connection(s) to the real Local Agent port were refused: ${[...new Set(blocked)].join(", ")}\n`);
  process.exitCode = 1;
});
