#!/usr/bin/env node
// Hermetic suites must never reach the developer's real Local Agent
// (127.0.0.1:47131). Build 219 found seven node/fleet smokes doing it on
// every validation run since Build 216: nodeService.saveNode lists nodes
// with Local Agent discovery, and only harnesses that opted in to
// pinAgentRoots' isolation pointed discovery elsewhere.
//
// L1 the guard preload refuses and reports a real-Agent connection, and
//    leaves other ports alone.
// L2 pinAgentRoots isolates discovery by default; opting out writes nothing;
//    a folder that already names a port keeps it.
// L3 saveNode plus a default listNodes under pinAgentRoots makes no
//    connection to the real Agent port (fails on the opt-in helper).
// L4 the seven suites that leaked isolate their config folder.
const assert = require("assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const repoRoot = path.resolve(__dirname, "..");
const guardPath = path.join(repoRoot, "test-helpers", "forbid-real-local-agent.js");
const REAL_PORT = 47131;

function childEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.ANXHUB_CONFIG_DIR;
  delete env.AGENT_URL;
  delete env.AGENT_TOKEN;
  return env;
}

function runNode(args, options = {}) {
  return spawnSync(process.execPath, args, { cwd: repoRoot, encoding: "utf8", timeout: 60000, env: childEnv(options.env) });
}

async function childSaveNode() {
  const { pinAgentRoots } = require("../test-helpers/pin-agent-roots");
  pinAgentRoots("anx-local-agent-isolation-");
  const nodeService = require("../src/services/nodeService");
  const token = "isolation-token";
  const server = http.createServer((request, response) => {
    const ok = request.headers.authorization === `Bearer ${token}`;
    response.writeHead(ok ? 200 : 401, { "content-type": "application/json" });
    if (!ok) return response.end(JSON.stringify({ error: { code: "UNAUTHORIZED" } }));
    if (request.url === "/api/v1/health") {
      return response.end(JSON.stringify({ ok: true, apiVersion: "1", protocolVersion: 1, identity: { deviceId: "isolation-node", hostname: "Isolation", platform: "linux", agentVersion: "1.7.0" } }));
    }
    return response.end(JSON.stringify({ ok: true }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await nodeService.saveNode({ displayName: "Isolation", agentUrl: `http://127.0.0.1:${server.address().port}`, agentToken: token });
    await nodeService.listNodes();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function checkGuard() {
  const leak = runNode(["-r", guardPath, "-e", `require("net").connect(${REAL_PORT}, "127.0.0.1").on("error", (e) => console.log(e.code));`]);
  assert.strictEqual(leak.status, 1, "L1: a connection to the real Agent port must fail the process");
  assert.match(leak.stdout, /ECONNREFUSED/, "L1: the connection must be refused, as if nothing listened");
  assert.match(leak.stderr, /\[forbid-real-local-agent\] 1 connection\(s\)/, "L1: the refusal must be reported");
  const other = runNode(["-r", guardPath, "-e", `const s=require("net").createServer().listen(0,"127.0.0.1",()=>{require("net").connect(s.address().port,"127.0.0.1",function(){this.end();s.close();console.log("connected");});});`]);
  assert.strictEqual(other.status, 0, `L1: other ports must be untouched: ${other.stderr}`);
  assert.match(other.stdout, /connected/, "L1: a connection to another port must succeed");
  console.log("L1 guard refuses and reports the real Agent port only: ok");
}

function checkPinDefaults() {
  const probe = (options) => runNode(["-e", `const { pinAgentRoots } = require("./test-helpers/pin-agent-roots"); pinAgentRoots("anx-isolation-pin-", ${options}); const f = require("path").join(process.env.ANXHUB_CONFIG_DIR, "agent-runtime.json"); console.log(require("fs").existsSync(f) ? JSON.stringify(JSON.parse(require("fs").readFileSync(f, "utf8"))) : "none");`]);
  const byDefault = probe("{}");
  assert.strictEqual(byDefault.status, 0, byDefault.stderr);
  const port = Number(JSON.parse(byDefault.stdout.trim()).port);
  assert(port > 0 && port !== REAL_PORT, `L2: default isolation must name a port other than ${REAL_PORT} (got ${byDefault.stdout.trim()})`);
  const optedOut = probe("{ isolateLocalAgent: false }");
  assert.strictEqual(optedOut.status, 0, optedOut.stderr);
  assert.strictEqual(optedOut.stdout.trim(), "none", "L2: opting out must write no runtime config");

  const { isolateLocalAgentDiscovery } = require("../test-helpers/pin-agent-roots");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "anx-isolation-keep-"));
  try {
    const runtimePath = path.join(temp, "agent-runtime.json");
    fs.writeFileSync(runtimePath, `${JSON.stringify({ port: 45555 })}\n`);
    isolateLocalAgentDiscovery(temp);
    assert.strictEqual(JSON.parse(fs.readFileSync(runtimePath, "utf8")).port, 45555, "L2: an existing runtime config must be kept");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  console.log("L2 pinAgentRoots isolates by default, opt-out and existing config respected: ok");
}

function checkSaveNode() {
  const result = runNode(["-r", guardPath, __filename, "--child-save-node"]);
  assert.strictEqual(result.status, 0, `L3: saveNode under pinAgentRoots must not reach the real Agent port:\n${result.stderr.slice(-800)}`);
  console.log("L3 saveNode and listNodes under pinAgentRoots stay off the real Agent: ok");
}

function checkLeakedSuites() {
  const suites = [
    "local-agent-pairing-smoke.js",
    "node-lifecycle-smoke.js",
    "multi-node-fleet-smoke.js",
    "workload-transfer-smoke.js",
    "node-connection-workflow-smoke.js",
    "security-backup-smoke.js",
    "device-architecture-smoke.js",
  ];
  for (const name of suites) {
    const source = fs.readFileSync(path.join(__dirname, name), "utf8");
    const pinned = /pinAgentRoots\(/.test(source) && !/isolateLocalAgent:\s*false/.test(source);
    assert(pinned || source.includes("isolateLocalAgentDiscovery("), `L4: ${name} must isolate Local Agent discovery`);
  }
  console.log(`L4 the ${suites.length} suites that leaked isolate discovery: ok`);
}

if (process.argv.includes("--child-save-node")) {
  childSaveNode().catch((error) => {
    console.error(error);
    process.exit(1);
  });
} else {
  checkGuard();
  checkPinDefaults();
  checkSaveNode();
  checkLeakedSuites();
  console.log("Local Agent isolation smoke checks passed.");
}
