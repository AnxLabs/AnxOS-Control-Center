"use strict";

// Build 219-B AnxHost Relay provider (src/shared/publicAccessProviderDetection.js
// createRelayProviderState / buildRelayServices / applyRelayState) and the
// provider attribution fix (src/shared/publicAccessAttribution.js, app.js).
//   R1 no AnxNet status: Setup required, no services, no address
//   R2 a network without a gateway: "No gateway", pointing at the AnxNet panel
//   R3 a gateway that can't be reached: degraded with the link's own message
//   R4 a connected gateway: each confirmed route is a Relay service with the
//      gateway's host:port, the shared server's name and its computer
//   R5 a saved share the gateway hasn't confirmed: "Reopening", no address,
//      not duplicated when its route is live
//   R6 applyRelayState changes only the Relay: Playit's provider, service and
//      the snapshot's connected provider stay (no automatic switch), and
//      applying it twice adds nothing
//   R7 attribution: a Relay selection never shows Playit's service or address;
//      Playit keeps its own fallback
//   R8 app.js and index.html use the shared rule
//   R9 nothing from the AnxNet status beyond names, ports and addresses
//      (keys, fingerprints, grants) reaches the snapshot
// Run: node scripts/relay-provider-smoke.js

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const detection = require("../src/shared/publicAccessProviderDetection");
const attribution = require("../src/shared/publicAccessAttribution");

const root = path.resolve(__dirname, "..");
const results = [];
function check(id, name, fn) {
  fn();
  results.push(id);
  console.log(`PASS ${id} ${name}`);
}

const context = { nodeId: "application-host", platform: "win32", checkedAt: "2026-12-01T00:00:00.000Z" };
const network = { networkId: "net-1", name: "Home", role: "owner", ownerFingerprint: "aa:bb", ownerPublicKey: "-----BEGIN PUBLIC KEY-----X", relays: [], gateways: [] };
const devices = [{ deviceId: "dev-pc", hostname: "anx-pc" }, { deviceId: "dev-lab", hostname: "anxlab" }];
const services = [
  { serviceId: "svc-mc", deviceId: "dev-lab", name: "Survival", port: 25565, protocol: "tcp" },
  { serviceId: "svc-val", deviceId: "dev-pc", name: "Valheim", port: 2456, protocol: "udp" },
];
const gateway = { host: "edge.example.net", port: 47700, fingerprint: "ff:ee:dd", grant: "signed-grant-value" };
const connectedStatus = {
  running: true,
  network: { ...network, gateways: [gateway] },
  devices,
  services,
  edgeLinks: [{ role: "gateway", host: "edge.example.net", port: 47700, state: "connected", message: "" }, { role: "relay", host: "edge.example.net", port: 47700, state: "connected", message: "" }],
  publicRoutes: [
    { routeId: "r1", serviceId: "svc-mc", protocol: "tcp", publicHost: "edge.example.net", publicPort: 30001, gateway, linkKey: "g1" },
    { routeId: "r2", serviceId: "svc-val", protocol: "udp", publicHost: "edge.example.net", publicPort: 30002, gateway, linkKey: "g1" },
  ],
  publicRouteErrors: [],
};

check("R1", "no AnxNet status reads Setup required", () => {
  for (const status of [null, { running: false, network: null }]) {
    const state = detection.createRelayProviderState(context, status);
    assert.strictEqual(state.id, "anxos-relay");
    assert.strictEqual(state.experimental, true);
    assert.strictEqual(state.lifecycleState, "setup-required");
    assert.strictEqual(state.publicAddress, null);
    assert.strictEqual(state.connected, false);
    assert.deepStrictEqual(detection.buildRelayServices(status, context), []);
  }
  assert.match(detection.createRelayProviderState(context, { running: true, network: null }).recoveryAction, /Create or join an AnxNet network/);
});

check("R2", "a network without a gateway says so", () => {
  const state = detection.createRelayProviderState(context, { running: true, network, devices, services, edgeLinks: [], publicRoutes: [] });
  assert.strictEqual(state.displayState, "No gateway");
  assert.strictEqual(state.lifecycleState, "setup-required");
  assert.match(state.recoveryAction, /you run yourself/);
  // The installed app can't open repository files: name the real panel
  // (src/renderer/anxnetPanel.js) instead (RC1 acceptance).
  assert.match(state.recoveryAction, /Computers › AnxNet › Relay, gateway and technical details/);
  assert.doesNotMatch(state.recoveryAction, /docs\/|\.md\b/);
  assert.strictEqual(state.experimental, true);
  assert.match(state.recoveryAction, /doesn't provide or rent/);
});

check("R3", "an unreachable gateway is degraded with its own message", () => {
  const status = { ...connectedStatus, edgeLinks: [{ role: "gateway", host: "edge.example.net", port: 47700, state: "connecting", message: "connect ETIMEDOUT" }], publicRoutes: [] };
  const state = detection.createRelayProviderState(context, status);
  assert.strictEqual(state.lifecycleState, "degraded");
  assert.strictEqual(state.displayState, "Gateway unreachable");
  assert.match(state.recoveryAction, /ETIMEDOUT/);
  assert.strictEqual(state.publicAddress, null);
  assert.strictEqual(state.diagnostics[0].ok, false);
  // A relay-role link being connected doesn't make the gateway reachable.
  const relayOnly = detection.createRelayProviderState(context, { ...status, edgeLinks: [{ role: "relay", host: "edge.example.net", port: 47700, state: "connected" }] });
  assert.notStrictEqual(relayOnly.lifecycleState, "running");
});

check("R4", "confirmed routes become Relay services", () => {
  const state = detection.createRelayProviderState(context, connectedStatus);
  assert.strictEqual(state.lifecycleState, "running");
  assert.strictEqual(state.connected, true);
  assert.strictEqual(state.displayState, "2 shared");
  assert.strictEqual(state.publicAddress, "edge.example.net:30001");
  const list = detection.buildRelayServices(connectedStatus, context);
  assert.deepStrictEqual(list.map((entry) => [entry.providerId, entry.name, entry.deviceName, entry.localPort, entry.publicAddress, entry.protocol, entry.status]), [
    ["anxos-relay", "Survival", "anxlab", 25565, "edge.example.net:30001", "tcp", "Public"],
    ["anxos-relay", "Valheim", "anx-pc", 2456, "edge.example.net:30002", "udp", "Public"],
  ]);
  assert(list.every((entry) => entry.providerName === "AnxHost Relay"));
});

check("R5", "unconfirmed saved shares read Reopening, without duplicates", () => {
  const status = {
    ...connectedStatus,
    publicRoutes: [connectedStatus.publicRoutes[0]],
    publicRouteErrors: [{ serviceId: "svc-val", message: "ANXNET_GATEWAY_REFUSED: port range full" }, { serviceId: "svc-mc", message: "stale" }],
  };
  const list = detection.buildRelayServices(status, context);
  assert.strictEqual(list.length, 2);
  const pending = list.find((entry) => entry.name === "Valheim");
  assert.strictEqual(pending.status, "Reopening");
  assert.strictEqual(pending.publicAddress, null);
  assert.match(pending.lastError, /port range full/);
  assert.strictEqual(list.filter((entry) => entry.name === "Survival").length, 1);
});

const playitProvider = detection.buildPlayitProviderState({ installed: true, running: true, connected: true, tunnelAddress: "fun-cat.gl.joinmc.link:12345" }, context);
const playitService = detection.buildServiceFromPlayitSnapshot({ installed: true, running: true, connected: true, tunnelAddress: "fun-cat.gl.joinmc.link:12345", localPort: 25565 }, context);
const base = {
  ...context,
  provider: playitProvider,
  connectedProvider: playitProvider.name,
  providers: [playitProvider, detection.createManualPortForwardingProviderState(context), detection.createRelayProviderState(context)],
  services: [playitService],
};
const merged = detection.applyRelayState(base, connectedStatus);
const unconfigured = detection.applyRelayState(base, null);

check("R6", "applyRelayState changes only the Relay and never switches providers", () => {
  assert.strictEqual(merged.provider, playitProvider, "the snapshot's provider stays Playit");
  assert.strictEqual(merged.connectedProvider, "Playit.gg");
  assert.deepStrictEqual(merged.providers.map((provider) => provider.id), ["playit", "manual-port-forwarding", "anxos-relay"]);
  assert.strictEqual(merged.services[0], playitService, "Playit's service is unchanged and still first");
  assert.strictEqual(merged.services.filter((service) => service.providerId === "anxos-relay").length, 2);
  const twice = detection.applyRelayState(merged, connectedStatus);
  assert.strictEqual(twice.providers.length, 3);
  assert.strictEqual(twice.services.length, 3);
  assert.strictEqual(unconfigured.services.length, 1);
  assert.strictEqual(unconfigured.providers.find((provider) => provider.id === "anxos-relay").lifecycleState, "setup-required");
});

check("R7", "a Relay selection never shows Playit's service or address", () => {
  const relay = unconfigured.providers.find((provider) => provider.id === "anxos-relay");
  assert.strictEqual(attribution.selectProviderService(unconfigured.services, "anxos-relay", "playit-primary"), null, "not even when Playit's service was the selected one");
  assert.strictEqual(attribution.providerPublicAddress(relay, playitService, { playitFallback: "fun-cat.gl.joinmc.link:12345" }), "");
  assert.strictEqual(attribution.allowsPlayitFallback("anxos-relay"), false);
  assert.strictEqual(attribution.selectProviderService(merged.services, "anxos-relay").publicAddress, "edge.example.net:30001");
  assert.strictEqual(attribution.selectProviderService(merged.services, "playit"), playitService);
  assert.strictEqual(attribution.providerPublicAddress(playitProvider, null, { playitFallback: "configured.playit.gg" }), "fun-cat.gl.joinmc.link:12345");
  assert.strictEqual(attribution.providerPublicAddress({ id: "playit" }, null, { playitFallback: "configured.playit.gg" }), "configured.playit.gg", "Playit keeps its own fallback");
  assert.strictEqual(attribution.providerPublicAddress({ id: "cloudflare-tunnel" }, playitService, { playitFallback: "configured.playit.gg" }), "", "no provider borrows Playit's address");
});

check("R9", "no keys, fingerprints or grants reach the snapshot", () => {
  const text = JSON.stringify(merged.providers.find((provider) => provider.id === "anxos-relay")) + JSON.stringify(merged.services);
  for (const leak of ["ff:ee:dd", "signed-grant-value", "BEGIN PUBLIC KEY", "aa:bb", "linkKey"]) assert(!text.includes(leak), `the snapshot must not carry ${leak}`);
});

check("R8", "app.js and index.html use the shared attribution rule", () => {
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const selected = app.slice(app.indexOf("function getSelectedPublicAccessService("), app.indexOf("function getPublicAccessActionDefinitions("));
  assert.match(selected, /AnxPublicAccessAttribution\.selectProviderService\(services, provider\?\.id/);
  assert(!/services\[0\]/.test(selected), "no first-service fallback");
  const actions = app.slice(app.indexOf("function getPublicAccessActionDefinitions("), app.indexOf("function getPublicAccessActionDefinitions(") + 900);
  assert.match(actions, /allowsPlayitFallback\(provider\.id\)/);
  assert.match(actions, /playitFallback && \(latestPlayitSnapshot\?\.tunnelAddress/);
  const metrics = app.slice(app.indexOf("function renderPublicAccessProviderMetricFields("), app.indexOf("function renderPublicAccessProviderMetricFields(") + 400);
  assert.match(metrics, /providerPublicAddress\(provider, service\)/);
  const attributionTag = html.indexOf('src="src/shared/publicAccessAttribution.js"');
  assert(attributionTag > 0 && attributionTag < html.indexOf('src="app.js"'), "the shared rule loads before app.js");
  assert(!/AnxHost Relay<\/strong>\s*<span[^>]*>Coming Soon/.test(html), "the static list no longer says Coming Soon");
  const service = fs.readFileSync(path.join(root, "src/services/publicAccessProviderService.js"), "utf8");
  assert.match(service, /return applyRelayState\(snapshot, anxnet\);/);
});

assert.strictEqual(results.length, 9);
console.log(`Relay provider smoke: ${results.length}/9 passed.`);
