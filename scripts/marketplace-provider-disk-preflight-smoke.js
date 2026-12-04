const assert = require("assert");
const fs = require("fs");

// Pin runtime roots before service modules load (eb13b83 job-store leak lesson).
const { pinAgentRoots } = require("../test-helpers/pin-agent-roots");
pinAgentRoots("anx-marketplace-disk-preflight-");

const agentClient = require("../src/services/agentClient");
const marketplaceInstallService = require("../src/services/marketplaceInstallService");

async function main() {
  const originalGetSystemStats = agentClient.getSystemStats;
  try {
    agentClient.getSystemStats = async () => ({ disk: { availableBytes: 16 * 1024 ** 3, totalBytes: 32 * 1024 ** 3, mount: "/" } });
    const passed = await marketplaceInstallService._test.assertProviderInstallDiskSpace({}, { nodeId: "node-a" });
    assert.strictEqual(passed.requiredFreeBytes, 8 * 1024 ** 3);
    assert.strictEqual(passed.freeBytes, 16 * 1024 ** 3);

    agentClient.getSystemStats = async () => ({ disk: { availableBytes: 2 * 1024 ** 3 } });
    await assert.rejects(
      () => marketplaceInstallService._test.assertProviderInstallDiskSpace({}, { nodeId: "node-a" }),
      (error) => error?.code === "INSUFFICIENT_DISK_SPACE" && error?.details?.retryable === false,
    );

    agentClient.getSystemStats = async () => ({ disk: {} });
    await assert.rejects(
      () => marketplaceInstallService._test.assertProviderInstallDiskSpace({}, { nodeId: "node-a" }),
      (error) => error?.code === "DISK_SPACE_CHECK_UNAVAILABLE" && error?.details?.retryable === true,
    );
  } finally {
    agentClient.getSystemStats = originalGetSystemStats;
  }

  // The app itself as the target ("Windows Desktop"): its disk is this PC's.
  // The check asked the default Agent address instead, so it failed on a PC
  // without a Local Agent and reached an unrelated one on a PC with it.
  const originalFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async (url) => { requested.push(String(url)); throw Object.assign(new Error("no Agent here"), { code: "ECONNREFUSED" }); };
  try {
    const preflight = await marketplaceInstallService.getInstallDiskPreflight({ nodeId: "application-host" });
    const stats = fs.statfsSync(process.env.ANXHUB_CONFIG_DIR);
    const actual = Number(stats.bavail) * Number(stats.bsize);
    assert.strictEqual(preflight.checked, true);
    assert.deepStrictEqual(requested, [], "the app's own disk must be read without asking an Agent");
    assert.ok(Math.abs(preflight.freeBytes - actual) < 1024 ** 3, `free space must be this drive's: ${preflight.freeBytes} against ${actual}`);
    assert.strictEqual(preflight.ok, true, `${preflight.code || ""} ${preflight.message || ""}`);
    const tooMuch = await marketplaceInstallService.getInstallDiskPreflight({ nodeId: "application-host", minFreeBytes: Number.MAX_SAFE_INTEGER });
    assert.strictEqual(tooMuch.code, "INSUFFICIENT_DISK_SPACE");
    // Control: an explicit address is a request to that Agent, never this disk.
    await assert.rejects(agentClient.getSystemStats({ backendMode: "local", agentUrl: "http://127.0.0.1:9", agentToken: "" }));
    assert.deepStrictEqual(requested.map((url) => new URL(url).host), ["127.0.0.1:9"]);
    // Control: a connection test with no address tests the default Agent. The
    // public health reply is not enough; the token must still be refused.
    const paths = [];
    globalThis.fetch = async (url) => {
      paths.push(new URL(url).pathname);
      const ok = new URL(url).pathname === "/api/v1/health";
      return new Response(JSON.stringify(ok ? { ok: true, apiVersion: "1" } : { error: { code: "UNAUTHORIZED", message: "wrong token" } }), { status: ok ? 200 : 401, headers: { "content-type": "application/json" } });
    };
    const tested = await agentClient.testConnection({ backendMode: "local", agentUrl: "", agentToken: "wrong" });
    assert.ok(paths.includes("/api/v1/stats"), `a connection test must check the token with the Agent: ${paths.join(", ")}`);
    assert.strictEqual(tested.connected, false, "a wrong token must not read as connected");
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log("Marketplace provider disk preflight smoke checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
