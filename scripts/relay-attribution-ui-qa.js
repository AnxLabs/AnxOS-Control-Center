"use strict";

// Build 219-B in the real app: the Sharing page shows each provider's own
// address. Before the fix, selecting "AnxHost Relay" showed Playit's address.
//   A1 with a Playit tunnel and an unconfigured Relay, selecting the Relay
//      shows no Playit address and the Relay's own setup state
//   A2 with a confirmed Relay route, the Relay shows the gateway's address and
//      Playit still shows its own
//   A3 the static provider list says Experimental, not Coming Soon; no
//      renderer errors
// The snapshots go through the production builders
// (publicAccessProviderDetection) and the page's own render path.
// Usage: node scripts/relay-attribution-ui-qa.js

const detection = require("../src/shared/publicAccessProviderDetection");
const { launchRealApp } = require("./test-helpers/anxhost-real-app");
const { signInQaOwner } = require("./test-helpers/qa-owner");

const results = [];
const check = (id, ok, message) => {
  results.push({ id, ok: Boolean(ok), message });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} ${message}`);
};

const PLAYIT_ADDRESS = "fun-cat.gl.joinmc.link:12345";
const context = { nodeId: "qa", platform: "linux", checkedAt: new Date().toISOString() };
const playitRaw = { installed: true, running: true, connected: true, tunnelAddress: PLAYIT_ADDRESS, localPort: 25565, protocol: "tcp" };
const base = {
  ...context,
  provider: detection.buildPlayitProviderState(playitRaw, context),
  connectedProvider: "Playit.gg",
  providers: [detection.buildPlayitProviderState(playitRaw, context), detection.createManualPortForwardingProviderState(context), detection.createRelayProviderState(context)],
  services: [detection.buildServiceFromPlayitSnapshot(playitRaw, context)],
  activeTunnels: 1,
  playit: { ...playitRaw, ...context },
};
const routed = detection.applyRelayState(base, {
  running: true,
  network: { networkId: "n", gateways: [{ host: "edge.example.net", port: 47700 }] },
  devices: [{ deviceId: "d", hostname: "anxlab" }],
  services: [{ serviceId: "s", deviceId: "d", name: "Survival", port: 25565, protocol: "tcp" }],
  edgeLinks: [{ role: "gateway", host: "edge.example.net", port: 47700, state: "connected" }],
  publicRoutes: [{ routeId: "r1", serviceId: "s", protocol: "tcp", publicHost: "edge.example.net", publicPort: 30001 }],
});

// Renders a snapshot, clicks one provider, and reads the detail fields, all
// in one turn so a background refresh can't interleave.
function selectProvider([snapshot, providerId]) {
  renderPublicAccessSnapshot(snapshot);
  document.querySelector(`[data-public-access-providers] [data-provider-id="${providerId}"]`)?.click();
  const field = (name) => document.querySelector(`.page[data-page="playit"] dd[data-field="${name}"]`)?.textContent.trim() || "";
  return { provider: field("publicAccessProvider"), address: field("playitTunnelAddress"), state: field("playitConnected"), page: document.querySelector('.page[data-page="playit"]').innerText };
}

async function run() {
  const real = await launchRealApp({ prefix: "anx-219-relay-qa-" });
  const { page, rendererErrors } = real;
  try {
    await signInQaOwner(page);
    await real.setViewport(1280, 800);
    await page.evaluate(() => window.showPage("playit"));
    await page.waitForTimeout(1500);

    const relayAlone = await page.evaluate(selectProvider, [base, "anxos-relay"]);
    check("A1", relayAlone.provider === "AnxHost Relay" && !relayAlone.address.includes("joinmc") && relayAlone.state === "Setup required",
      `Relay selected: provider "${relayAlone.provider}", address "${relayAlone.address}", state "${relayAlone.state}"`);

    const relayRouted = await page.evaluate(selectProvider, [routed, "anxos-relay"]);
    const playit = await page.evaluate(selectProvider, [routed, "playit"]);
    check("A2", relayRouted.address === "edge.example.net:30001" && playit.address === PLAYIT_ADDRESS,
      `Relay shows "${relayRouted.address}", Playit shows "${playit.address}"`);

    const statics = await page.evaluate(() => {
      const html = document.documentElement.outerHTML;
      return { comingSoon: /AnxHost Relay<\/strong>\s*<span[^>]*>Coming Soon/.test(html) };
    });
    check("A3", !statics.comingSoon && rendererErrors.length === 0, `no "Coming Soon" for the Relay; renderer errors: ${rendererErrors.length ? rendererErrors.join(" | ") : "none"}`);
  } finally {
    await real.close();
  }
  const failed = results.filter((result) => !result.ok);
  console.log(`RELAY ATTRIBUTION UI QA: ${failed.length ? "FAIL" : "PASS"} (${results.length - failed.length}/${results.length})`);
  process.exit(failed.length ? 1 : 0);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
