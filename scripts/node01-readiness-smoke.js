#!/usr/bin/env node
// Build 218-H: adding another computer (the owner's Node 01) is simple and
// reliable. Hermetic: two real Agent processes on this machine stand in for
// "Node 00" and "Node 01", with their own config, identity and instance roots
// in a temp folder. No real computer is contacted, provisioned or updated.
//
//   R1 Node 00 is added the way a user adds a computer: a pairing code only
//   R2 Node 01 is added later the same way; Node 00's record and key are untouched
//   R3 a used code is refused and saves nothing; a malformed code saves nothing
//   R4 the update overview lists every computer with a plain reason
//   R5 "Update all" runs one computer at a time and stops at the first failure
//   R6 pairing Node 01 again (a reinstall) keeps its id and name; Node 00 unaffected
const assert = require("assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const repoRoot = path.resolve(__dirname, "..");
const { pinAgentRoots } = require("../test-helpers/pin-agent-roots");
pinAgentRoots("anx-node01-readiness-desktop-");

const nodeService = require("../src/services/nodeService");
const { getNodeToken } = require("../src/services/nodeCredentialStore");
const { generateAgentToken, writeAgentConfigToken } = require("../src/shared/agentTokenStore");
const { getAgentUpdateOverview, updateAllAgents } = require("../src/services/agentUpdateManager");
const { describeAgentSummary } = require("../src/shared/updateExperience");

let root = null;
const results = [];
async function check(id, name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`PASS ${id} ${name}`);
  } catch (error) {
    results.push(false);
    console.error(`FAIL ${id} ${name}: ${error.stack || error.message}`);
  }
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

async function waitForAgent(url) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${url}/api/v1/health`)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Agent at ${url} did not start.`);
}

async function createAgent(name) {
  const agentRoot = path.join(root, name);
  const configDir = path.join(agentRoot, "config");
  const instanceRoot = path.join(agentRoot, "instances");
  for (const dir of [configDir, instanceRoot, path.join(agentRoot, "logs")]) fs.mkdirSync(dir, { recursive: true });
  // Each Agent starts enrolled with its own bootstrap credential (the same
  // fixture pattern as multi-node-fleet-smoke); pairing then replaces it.
  writeAgentConfigToken(path.join(configDir, "agent.json"), generateAgentToken(), { backendMode: "agent" });
  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(repoRoot, "agent", "src", "server.js")], {
    cwd: path.join(repoRoot, "agent"),
    env: {
      ...process.env,
      ANXHUB_CONFIG_DIR: configDir,
      ANXHUB_AGENT_CONFIG_PATH: path.join(configDir, "agent.json"),
      AGENT_HOST: "127.0.0.1",
      AGENT_PORT: String(port),
      AGENT_IDENTITY_PATH: path.join(configDir, "identity.json"),
      AGENT_INSTANCE_ROOT: instanceRoot,
      AGENT_INSTANCE_EXECUTABLE_ROOTS: path.dirname(process.execPath),
      ANXOS_LOG_DIR: path.join(agentRoot, "logs"),
    },
    stdio: "ignore",
  });
  await waitForAgent(url);
  return { name, url, child };
}

function stopAgent(agent) {
  return new Promise((resolve) => {
    const child = agent?.child;
    if (!child || child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once("exit", () => resolve());
    child.kill("SIGTERM");
    setTimeout(resolve, 8000).unref?.();
  });
}

async function newPairingCode(agent) {
  const response = await fetch(`${agent.url}/api/v1/pairing/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.strictEqual(response.status, 200, `${agent.name} opens a pairing session`);
  const body = await response.json();
  assert(body.pairingCode, "a pairing code is returned");
  return body.pairingCode;
}

function savedAgentNodes() {
  const parsed = JSON.parse(fs.readFileSync(nodeService.getNodesPath(), "utf8"));
  return (parsed.nodes || []).filter((node) => node.kind !== "application-host" && node.id !== "application-host");
}

async function main() {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "anx-node01-readiness-"));
  let node00 = null;
  let node01 = null;
  try {
    node00 = await createAgent("node-00");
    node01 = await createAgent("node-01");
    let node00Record = null;
    let node00Token = null;
    let node01Id = null;

    await check("R1", "Node 00 is added with a pairing code only", async () => {
      const paired = await nodeService.pairNodeFromCode({ pairingCode: await newPairingCode(node00), displayName: "Node 00" });
      assert.strictEqual(paired.node.displayName, "Node 00");
      assert.strictEqual((await nodeService.checkNodeHealth(paired.node.id)).state, "online");
      node00Record = savedAgentNodes().find((node) => node.id === paired.node.id);
      node00Token = getNodeToken(paired.node.id);
      assert(node00Record && node00Token, "the record and its key are saved");
      assert(!JSON.stringify(savedAgentNodes()).includes(node00Token), "the key is not stored in nodes.json");
    });

    await check("R2", "Node 01 is added later; Node 00 is untouched", async () => {
      const paired = await nodeService.pairNodeFromCode({ pairingCode: await newPairingCode(node01), displayName: "Node 01" });
      node01Id = paired.node.id;
      assert.notStrictEqual(node01Id, node00Record.id);
      assert.strictEqual((await nodeService.checkNodeHealth(node01Id)).state, "online");
      assert.strictEqual((await nodeService.checkNodeHealth(node00Record.id)).state, "online");
      assert.strictEqual(getNodeToken(node00Record.id), node00Token, "Node 00 keeps its key");
      assert.notStrictEqual(getNodeToken(node01Id), node00Token, "each computer has its own key");
      const now00 = savedAgentNodes().find((node) => node.id === node00Record.id);
      for (const field of ["id", "displayName", "agentUrl", "baseUrl"]) assert.deepStrictEqual(now00[field], node00Record[field], `Node 00 ${field} unchanged`);
      assert.deepStrictEqual(now00.agentIdentity?.deviceId, node00Record.agentIdentity?.deviceId);
      assert.strictEqual(savedAgentNodes().length, 2);
    });

    await check("R3", "a used or malformed code is refused and saves nothing", async () => {
      const code = await newPairingCode(node01);
      await nodeService.pairNodeFromCode({ pairingCode: code, displayName: "Node 01" });
      const before = JSON.stringify(savedAgentNodes().map((node) => node.id).sort());
      await assert.rejects(nodeService.pairNodeFromCode({ pairingCode: code }), "a code works once");
      await assert.rejects(nodeService.pairNodeFromCode({ pairingCode: "ANX-0000-0000-0000.not-a-code" }), "a malformed code is refused");
      assert.strictEqual(JSON.stringify(savedAgentNodes().map((node) => node.id).sort()), before, "nothing was added or removed");
    });

    await check("R4", "the update overview lists every computer with a plain reason", async () => {
      const overview = await getAgentUpdateOverview({
        // The same adapter nodesIpc uses for nodes:agentUpdateOverview.
        listNodes: async () => (await nodeService.listNodes({ discoverLocalAgent: false }))?.nodes || [],
        desktopBuild: "2.0-build218",
        getProfileForNode: () => null,
      });
      const ours = overview.nodes.filter((entry) => [node00Record.id, node01Id].includes(entry.nodeId));
      assert.strictEqual(ours.length, 2, "both computers are listed");
      for (const entry of ours) assert(entry.state && entry.reason && entry.reason.length > 8, `${entry.name}: ${entry.state} / ${entry.reason}`);
      const summary = describeAgentSummary({ nodes: ours });
      assert(/2 other computers/.test(summary.headline), summary.headline);
      console.log(`INFO ${ours.map((entry) => `${entry.name}: ${entry.state}`).join("; ")}`);
    });

    await check("R5", "Update all runs one computer at a time and stops at the first failure", async () => {
      const overview = {
        nodes: [
          { nodeId: "node-00", name: "Node 00", canUpdate: true, targetBuild: "2.0-build218" },
          { nodeId: "node-01", name: "Node 01", canUpdate: true, targetBuild: "2.0-build218" },
          { nodeId: "node-02", name: "Node 02", canUpdate: true, targetBuild: "2.0-build218" },
        ],
      };
      let inFlight = 0;
      let maxInFlight = 0;
      const started = [];
      const summary = await updateAllAgents({
        overview,
        updateAgent: async (nodeId) => {
          started.push(nodeId);
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          await new Promise((resolve) => setTimeout(resolve, 30));
          inFlight -= 1;
          if (nodeId === "node-01") throw Object.assign(new Error("health check failed"), { code: "REMOTE_AGENT_UPDATE_HEALTH_FAILED" });
          return { updated: true };
        },
      });
      assert.strictEqual(maxInFlight, 1, "never two computers at once");
      assert.deepStrictEqual(started, ["node-00", "node-01"], "the third computer is not started after a failure");
      assert.strictEqual(summary.ok, false);
      assert.strictEqual(summary.results.find((result) => result.nodeId === "node-02").code, "AGENT_UPDATE_NOT_STARTED");
    });

    await check("R6", "pairing Node 01 again keeps its id and name; Node 00 unaffected", async () => {
      const again = await nodeService.pairNodeFromCode({ pairingCode: await newPairingCode(node01) });
      assert.strictEqual(again.node.id, node01Id);
      assert.strictEqual(again.node.displayName, "Node 01");
      assert.strictEqual(getNodeToken(node00Record.id), node00Token);
      assert.strictEqual(savedAgentNodes().length, 2);
    });
  } finally {
    await stopAgent(node00);
    await stopAgent(node01);
    fs.rmSync(root, { recursive: true, force: true });
  }
  const failed = results.filter((ok) => !ok).length;
  console.log(`${results.length - failed}/${results.length} passed`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
