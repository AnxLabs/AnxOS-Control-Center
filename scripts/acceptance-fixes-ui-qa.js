#!/usr/bin/env node
"use strict";

// The six Build 212 acceptance findings, checked in the REAL Electron app
// (isolated profile and config, --qa-mode, a test Agent on this PC started by
// this script). Never touches the installed app, its Local Agent or its data.
//   A1 Agent Control and Computers show the build the Agent reports
//      (identity.agentArtifactVersion), never the "0.1.0" placeholder; an
//      Agent that reports no build reads "Build not reported"
//   A2 while AnxOS is locked, background polling sends no protected requests
//      (no LOGIN_REQUIRED stream in ipc.log), and it resumes after the unlock
//   A3 with an offline REMOTE computer selected, Home never says "Connect
//      your local Agent"; its action opens that computer
//   A4 Docker: Restart, Remove and Logs of every row are visible without
//      horizontal scrolling at 1100, 1440 and 1920 px wide windows
//   A5 SSH: the status line shows the active session's own message, not the
//      last event of another session
//   A6 Files: the Folders pill reflects the selected storage, not the
//      selected computer's Agent: an offline computer's storage never reads
//      "Connected" while another computer is selected and online
// Found by the RC2 acceptance in the installed app:
//   A7 after switching from an online computer to an offline one, Home's
//      setup checklist describes the offline one, not the earlier Agent
//      Control reply
//   A8 the metrics notice for an offline computer does not outlive the switch
//      to an online one, and every error toast leaves the screen by itself
//      (measured by computed opacity, not by class)
// Found by the Build 214 RC1 acceptance in the installed app:
//   A9 a required input in Advanced options (bot token, project .zip, media
//      folder) opens it when the template is chosen, and a missing one is
//      shown and focused instead of hidden inside the closed section
// Found by the Build 219 RC5 acceptance in the installed app:
//   A10 the Local AnxHost Agent card acts on this PC, whichever computer is
//       selected
//   A11 right after another computer is selected, Agent Control neither shows
//       nor acts on the one selected before
//   A12 the CPU, latency and uptime of an Agent that is down are never 0
//   A13 cancelling New Folder or New File says nothing; an unusable name is
//       refused in the dialog, which stays open
//   A14 a page opens at its top; dialog text stays clear of the close button; a
//       download whose size nobody gave reads "size unknown"
//   A15 "Restore AnxHost Helper" is offered after sign-in, without opening
//       Agent Control
// Found by the Build 219 RC6 acceptance in the installed app:
//   A16 after a switch, Agent Control claims nothing about the new computer
//       (not "Degraded", not "Not supported") until a reply read for it arrives
//   A17 Restart and Rotate Token on this PC's Agent ask first, because both stop
//       its servers, and after Stop the last "Running" reading is not shown again
//   A18 Home does not suggest "Install Docker" when Docker was never checked
//   A19 alerts name a computer, not its ID; a backup's retention reason is a
//       sentence; Rotate Token shows the device ID, not the client count
// Found by the Build 219 RC7 acceptance in the installed app:
//   A16 also: the Compatibility card and the status dot of the computer left go
//       too, and the new computer's reply doesn't wait for the old one's
//   A17 also: the old reading is gone as soon as the action ends, not only when
//       the next reply arrives
//   A20 Home reads the selected computer's containers after a switch and when it
//       is opened, and counts none before
//   A21 reading the server list doesn't grey out Start, Refresh or Create
//       Server, and a list read before Start never puts "Stopped" back
// Set ACCEPTANCE_QA_SHOTS=<dir> to keep screenshots. ANX_QA_APP_ROOT runs
// these checks against another checkout (used to show they fail before the
// fixes).
// Run: node scripts/acceptance-fixes-ui-qa.js

const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { _electron: electron } = require("playwright-core");
const { createIsolatedQaEnv } = require("./test-helpers/isolated-qa-env");
const { startServiceManagedAgent } = require("./test-helpers/service-managed-agent-fixture");

const appRoot = path.resolve(process.env.ANX_QA_APP_ROOT || path.join(__dirname, ".."));
const shotsDir = process.env.ACCEPTANCE_QA_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "anx-acceptance-shots-"));
const only = new Set(String(process.env.ACCEPTANCE_QA_ONLY || "").split(",").map((value) => value.trim()).filter(Boolean));
const runs = (id) => !only.size || only.has(id);

async function waitFor(page, predicate, arg, label, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await page.evaluate(predicate, arg).catch(() => false)) return;
    await page.waitForTimeout(200);
  }
  throw new Error(`timed out waiting for ${label}`);
}

function readIpcLog(logDir) {
  const file = path.join(logDir, "ipc.log");
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
}

function buildLabel(artifactVersion) {
  const match = String(artifactVersion || "").match(/^v?(\d+)\.(\d+)-build(\d+)$/i);
  return match ? `${Number(match[1])}.${Number(match[2])} Build ${Number(match[3])}` : "Build not reported";
}

// Agent readiness before anything is timed: an Agent's first /stats samples
// the hardware, which took 7.3 s on a loaded Windows PC (later samples
// 20-170 ms). A2 starts locked, so without this that first sample fell inside
// the 7 s it allows the dashboard to poll after the unlock, and A2 failed on
// Agent start-up rather than on the polling it checks.
async function waitForAgentStatsReady(agent, timeoutMs = 60000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${agent.url}/api/v1/stats`, { headers: { authorization: `Bearer ${agent.token}` } });
      if (response.ok) return Date.now() - started;
      last = `HTTP ${response.status}`;
    } catch (error) { last = error.message; }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`the test Agent did not answer /stats within ${timeoutMs / 1000} s (${last})`);
}

async function main() {
  const agent = await startServiceManagedAgent({ initial: "running" });
  const agentReadyMs = await waitForAgentStatsReady(agent);
  console.log(`Test Agent ready: first /stats answered in ${agentReadyMs} ms`);
  const qa = createIsolatedQaEnv("anx-acceptance-qa-config-");
  const write = (name, value) => fs.writeFileSync(path.join(qa.configDir, name), `${JSON.stringify(value, null, 2)}\n`);
  write("agent.json", { backendMode: "agent", agentUrl: "http://127.0.0.1:9", agentToken: "legacy-token-must-not-be-used" });
  // "lab" is the test Agent (online); "vps" points at a closed loopback port,
  // like a remote computer whose tunnel is down.
  write("nodes.json", { schemaVersion: 2, selectedNodeId: "lab", nodes: [
    { id: "lab", kind: "agent", name: "Lab", displayName: "Lab", baseUrl: agent.url, agentUrl: agent.url, enabled: true },
    { id: "vps", kind: "agent", name: "VPS", displayName: "VPS", baseUrl: "http://127.0.0.1:9", agentUrl: "http://127.0.0.1:9", enabled: true },
  ] });
  write("node-agent-credentials.json", { schemaVersion: 1, nodes: { lab: { agentToken: agent.token }, vps: { agentToken: crypto.randomBytes(16).toString("hex") } } });
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "anx-acceptance-qa-profile-"));
  const env = { ...process.env, ...qa.env, ANXOS_QA_MODE: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  for (const key of Object.keys(env)) if (key.startsWith("VSCODE_")) delete env[key];
  const app = await electron.launch({ args: [`--user-data-dir=${userData}`, "--no-sandbox", appRoot, "--qa-mode"], env });
  const errors = [];
  const shot = (page, name) => page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
  const failures = [];
  const check = async (id, fn) => {
    if (!runs(id)) return;
    try {
      await fn();
    } catch (error) {
      failures.push(`${id}: ${error.message}`);
      console.log(`FAIL ${id} ${error.message}`);
    }
  };
  try {
    const page = await app.firstWindow();
    page.on("pageerror", (error) => errors.push(error.message));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 960));
    await waitFor(page, () => typeof window.showPage === "function", null, "renderer", 60000);
    const useDevice = page.getByRole("button", { name: "Use this device" }).first();
    if (await useDevice.isVisible().catch(() => false)) await useDevice.click();
    // A test owner with a random per-run password that is never printed or saved.
    const testPassword = `Qa-${crypto.randomBytes(12).toString("hex")}-Zz9!`;
    const setup = await page.evaluate(async (password) => {
      const security = window.anxhub?.security || window.anx?.security;
      const created = await security.setupAdmin({ username: "qa-owner", password, passwordConfirm: password }).catch((error) => ({ error: error?.message }));
      return { error: created?.error || null };
    }, testPassword);
    assert.ok(!setup.error, `QA owner setup failed: ${setup.error}`);
    const unlock = async () => {
      const result = await page.evaluate(async (password) => {
        const security = window.anxhub?.security || window.anx?.security;
        return security.login({ username: "qa-owner", password }).then(() => null).catch((error) => error?.message || "login failed");
      }, testPassword);
      assert.strictEqual(result, null, `QA owner unlock failed: ${result}`);
    };

    // A2 (first, while the app starts locked like a fresh launch)
    await check("A2", async () => {
      await page.evaluate(async () => { const security = window.anxhub?.security || window.anx?.security; await security.logout().catch(() => {}); });
      // A locked launch on the page polling hits hardest: Computers.
      await page.evaluate(() => { try { localStorage.setItem("anxos.computers.selected.v1", "lab"); } catch {} });
      await page.reload();
      await waitFor(page, () => typeof window.showPage === "function", null, "renderer after lock", 60000);
      await waitFor(page, () => securityState && securityState.localOwnerAuthenticated !== true && document.querySelector("[data-security-title]")?.offsetParent !== null, null, "the sign-in screen", 30000);
      await page.evaluate(() => { window.showPage("nodes"); });
      await page.waitForTimeout(4000); // the one-off startup reads settle
      const lockedFrom = Date.now();
      await page.waitForTimeout(12000);
      const lockedTo = Date.now();
      const locked = readIpcLog(qa.logDir).filter((entry) => {
        const at = Date.parse(entry.timestamp);
        return at >= lockedFrom && at <= lockedTo && /LOGIN_REQUIRED|LOCAL_AUTHENTICATION_REQUIRED/.test(`${entry.errorCode || ""} ${entry.message || ""}`);
      });
      await shot(page, "a2-locked");
      assert.strictEqual(locked.length, 0, `no authorization errors while locked for 12 s (got ${locked.length}: ${[...new Set(locked.map((entry) => entry.operation))].join(", ")})`);
      await unlock();
      await page.reload();
      await waitFor(page, () => securityState?.localOwnerAuthenticated === true, null, "unlocked", 60000);
      if (await useDevice.isVisible().catch(() => false)) await useDevice.click();
      await page.evaluate(() => window.showPage("dashboard"));
      const resumedFrom = Date.now();
      await page.waitForTimeout(7000);
      const resumed = readIpcLog(qa.logDir).filter((entry) => Date.parse(entry.timestamp) >= resumedFrom && entry.operation === "system:getSnapshot" && entry.message === "IPC request completed");
      assert.ok(resumed.length >= 2, `the dashboard polls again after the unlock (${resumed.length} snapshots in 7 s)`);
      console.log(`PASS A2 locked: 0 authorization errors in 12 s; unlocked: ${resumed.length} snapshot reads in 7 s`);
    });
    if (!runs("A2")) {
      await unlock();
      // A reload during the app's first load cancels it (ERR_ABORTED) and never
      // finishes itself.
      await page.waitForLoadState("load");
      await page.reload();
      await waitFor(page, () => securityState?.localOwnerAuthenticated === true, null, "unlocked", 60000);
      if (await useDevice.isVisible().catch(() => false)) await useDevice.click();
    }
    await waitFor(page, () => (document.querySelector('[data-testid="shell-sidebar"]')?.getBoundingClientRect().width || 0) > 0, null, "app shell", 60000);
    await page.evaluate(async () => { await selectNode("lab"); });
    await waitFor(page, () => getNodeVisualState(getSelectedNode()) === "online", null, "the test Agent online", 60000);

    // A1
    await check("A1", async () => {
      const health = await fetch(`${agent.url}/api/v1/health`).then((response) => response.json());
      const expected = buildLabel(health?.identity?.agentArtifactVersion);
      assert.notStrictEqual(health?.identity?.agentVersion, undefined, "the test Agent reports the package placeholder too");
      await page.evaluate(() => window.showPage("agent-control"));
      await page.evaluate(() => refreshAgentControl({ includeConfig: true }));
      await waitFor(page, (label) => [...document.querySelectorAll('[data-agent-control-field="agentVersion"]')].some((field) => field.textContent === label), expected, `Agent Control version "${expected}"`, 30000).catch(async (error) => {
        console.log("Agent version fields:", await page.evaluate(() => [...document.querySelectorAll('[data-agent-control-field="agentVersion"]')].map((field) => field.textContent)));
        throw error;
      });
      const shown = await page.evaluate(() => ({
        fields: [...document.querySelectorAll('[data-agent-control-field="agentVersion"]')].map((field) => field.textContent),
        compatibility: getAgentCompatibilityView().agentVersion,
        computers: formatNodeAgentContext(getSelectedNode()),
        routes: describeNodeAgentBuild(getSelectedNode()),
        old: formatAgentVersionForDisplay({ agentVersion: "0.1.0", identity: { agentVersion: "0.1.0" } }),
        page: document.querySelector('.page[data-page="agent-control"]')?.textContent || "",
      }));
      assert.strictEqual(shown.compatibility, expected, "the compatibility card names the reported build");
      assert.ok(shown.computers.endsWith(`Agent ${expected}`), `Computers shows the reported build (${shown.computers})`);
      assert.ok(shown.routes.startsWith(`Agent ${expected}`), `Routes shows the reported build (${shown.routes})`);
      assert.strictEqual(shown.old, "Build not reported", "an Agent that reports only the placeholder reads Build not reported");
      assert.ok(!/Version 0\.1\.0|Agent 0\.1\.0/.test(shown.page), "Agent Control never shows the 0.1.0 placeholder");
      await shot(page, "a1-agent-control");
      console.log(`PASS A1 Agent Control, compatibility, Computers and Routes show "${expected}"; a build-less Agent reads "Build not reported"`);
    });

    // A3
    await check("A3", async () => {
      await page.evaluate(async () => { await selectNode("vps"); window.showPage("dashboard"); });
      await waitFor(page, () => getNodeVisualState(getSelectedNode()) === "offline", null, "VPS offline", 60000);
      await page.waitForTimeout(1500);
      const home = await page.evaluate(() => {
        const state = getFriendlyDashboardState();
        window.AnxHomeDashboard?.renderHome?.();
        return { next: state.next, setup: state.setup, text: document.querySelector('.page[data-page="dashboard"]')?.textContent || "" };
      });
      assert.ok(!/local Agent/i.test(`${home.next.title} ${home.next.detail}`), `the next step is not about this PC's Agent (${home.next.title})`);
      assert.strictEqual(home.next.title, "Reconnect VPS");
      assert.strictEqual(home.next.action, "selected-computer");
      assert.ok(!/Connect your local Agent/.test(home.text), "Home never shows Connect your local Agent for the remote computer");
      await shot(page, "a3-home-remote-offline");
      await page.evaluate(() => runDashboardFriendlyAction("selected-computer"));
      await waitFor(page, () => getActivePageName() === "nodes" && localStorage.getItem("anxos.computers.viewing.v1") === "vps", null, "Computers opened on VPS", 10000);
      console.log("PASS A3 an offline remote computer gets 'Reconnect VPS', which opens that computer, never 'Connect your local Agent'");
    });

    if (runs("A3")) {
      await page.evaluate(async () => { await selectNode("lab"); });
      await waitFor(page, () => getNodeVisualState(getSelectedNode()) === "online", null, "back on the test Agent", 60000);
    }

    // A4
    await check("A4", async () => {
      await app.evaluate(({ ipcMain }) => {
        const containers = ["sona-api", "sona-sandbox", "sona-plugins", "sona-staging-sandbox", "sona-staging-plugins", "sona-staging-api", "sona-staging-tunnel"].map((name, index) => ({
          id: `c${index}`.padEnd(12, "0"), name, image: `anxlabs/${name}:1.0.0`, state: "running", status: `Up ${35 + index} hours (healthy)`,
          ports: index % 2 ? "0.0.0.0:80${index}->80/tcp, [::]:80${index}->80/tcp" : "", runningFor: `${35 + index} hours ago`,
          cpuPercent: 1.2, memoryUsage: "809 MB / 15.4 GB", memoryPercent: 5,
        }));
        ipcMain.removeHandler("docker:getSnapshot");
        ipcMain.handle("docker:getSnapshot", async () => ({ installed: true, daemonRunning: true, available: true, version: "27.0.0", containers, summary: { runningContainers: containers.length, stoppedContainers: 0, totalContainers: containers.length, images: 7, volumes: 2 } }));
      });
      const results = [];
      for (const [width, height] of [[1100, 800], [1440, 960], [1920, 1080]]) {
        await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]?.setSize(size[0], size[1]), [width, height]);
        await page.evaluate(() => { window.showPage("docker"); window.AnxDockerWorkspace?.show?.("containers"); return refreshDockerStatus(); });
        await waitFor(page, () => document.querySelectorAll("[data-docker-list] tr").length === 7, null, "seven container rows", 20000);
        await page.evaluate(() => selectDockerContainer(document.querySelector("[data-docker-list] tr")?.dataset.dockerContainerId));
        await page.waitForTimeout(400);
        const layout = await page.evaluate(() => {
          const wrap = document.querySelector('.page[data-page="docker"] .docker-table-wrap');
          const box = wrap.getBoundingClientRect();
          const hidden = [];
          document.querySelectorAll("[data-docker-list] tr").forEach((row) => {
            row.querySelectorAll("[data-docker-row-action]").forEach((button) => {
              const rect = button.getBoundingClientRect();
              if (rect.width === 0 || rect.right > box.right + 1 || rect.left < box.left - 1) hidden.push(`${row.dataset.dockerContainerId}:${button.dataset.dockerRowAction}`);
            });
          });
          return { hidden, overflow: wrap.scrollWidth - wrap.clientWidth, wrap: Math.round(box.width) };
        });
        await shot(page, `a4-docker-${width}`);
        results.push(`${width}px: table ${layout.wrap}px, overflow ${layout.overflow}px`);
        assert.deepStrictEqual(layout.hidden, [], `at ${width}px every row action is visible (${layout.hidden.slice(0, 5).join(", ")})`);
        assert.ok(layout.overflow <= 1, `at ${width}px the container table needs no horizontal scrolling (overflow ${layout.overflow}px)`);
      }
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 960));
      console.log(`PASS A4 Docker row actions visible without horizontal scrolling (${results.join("; ")})`);
    });

    // A5
    await check("A5", async () => {
      await app.evaluate(({ ipcMain }) => {
        for (const channel of ["ssh:resize", "ssh:getSession", "ssh:write"]) {
          ipcMain.removeHandler(channel);
          ipcMain.handle(channel, async () => null);
        }
      });
      await page.evaluate(() => window.showPage("ssh"));
      await page.waitForTimeout(500);
      const send = (payload) => app.evaluate(({ BrowserWindow }, value) => BrowserWindow.getAllWindows()[0].webContents.send("ssh:status", value), payload);
      const nodeId = await page.evaluate(() => getSelectedNodeId());
      const session = (id, label, extra = {}) => ({ id, label, nodeId, status: "connected", shellReady: true, profileId: `profile-${id}`, endpoint: `${id}@192.0.2.${id === "alpha" ? 10 : 20}:22`, message: `Connected to ${label}. Shell ready.`, ...extra });
      await send({ type: "session-updated", session: session("alpha", "Alpha") });
      await send({ type: "session-updated", session: session("bravo", "Bravo") });
      await page.waitForTimeout(300);
      // Make Alpha active, then let Bravo's events arrive.
      await page.locator(".ssh-session-tabs .ssh-tab", { hasText: "Alpha" }).first().click();
      await send({ type: "session-updated", session: session("bravo", "Bravo", { message: "Connected to Bravo. Shell ready." }) });
      await send({ type: "session-closed", sessionId: "bravo", message: "Bravo disconnected." });
      await page.waitForTimeout(400);
      const alpha = await page.evaluate(() => ({ active: getActiveSshSession()?.id, message: document.querySelector('[data-ssh-status="message"]')?.textContent || "", session: document.querySelector('[data-ssh-status="session"]')?.textContent || "", endpoint: document.querySelector('[data-ssh-status="endpoint"]')?.textContent || "" }));
      await shot(page, "a5-ssh-alpha");
      assert.strictEqual(alpha.active, "alpha");
      assert.ok(!/Bravo/.test(alpha.message), `Alpha's status line never shows Bravo's events (${alpha.message})`);
      assert.match(alpha.message, /Alpha/, "Alpha's own message is shown");
      assert.ok(!/bravo|192\.0\.2\.20/i.test(`${alpha.session} ${alpha.endpoint}`), "session and endpoint belong to Alpha");
      await page.locator(".ssh-session-tabs .ssh-tab", { hasText: "Bravo" }).first().click();
      await page.waitForTimeout(300);
      const bravo = await page.evaluate(() => document.querySelector('[data-ssh-status="message"]')?.textContent || "");
      assert.match(bravo, /Bravo disconnected/, `switching to Bravo shows Bravo's own last message (${bravo})`);
      console.log("PASS A5 the SSH status line shows only the active session's messages");
    });

    // A6
    await check("A6", async () => {
      await page.evaluate(() => window.showPage("files"));
      await page.locator(".storage-connection-item", { hasText: "VPS" }).first().click({ timeout: 15000 }).catch(async (error) => { console.log("storage items:", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll(".storage-connection-item")].map((item) => item.textContent.replace(/\s+/g, " ").trim())))); throw error; });
      await waitFor(page, () => filesConnectionState.status !== "connecting" && Boolean(filesConnectionFailure || !filesConnectionState.connected), null, "the VPS storage attempt finished", 45000);
      await page.waitForTimeout(500);
      const vps = await page.evaluate(() => ({ pill: document.querySelector(".folder-tree-panel .panel-heading .status-pill")?.textContent, selected: getSelectedNodeId(), selectedOnline: getNodeVisualState(getSelectedNode()) }));
      await shot(page, "a6-files-vps");
      assert.strictEqual(vps.selected, "lab", "the online test Agent stays the selected computer");
      assert.strictEqual(vps.selectedOnline, "online");
      assert.notStrictEqual(vps.pill, "Connected", "the offline VPS storage never reads Connected");
      assert.ok(["Unavailable", "Disconnected"].includes(vps.pill), `the pill says the storage is not available (${vps.pill})`);
      await page.locator(".storage-connection-item", { hasText: agent.url }).first().click();
      await waitFor(page, () => filesConnectionState.connected === true, null, "Lab storage connected", 45000);
      await page.waitForTimeout(300);
      const lab = await page.evaluate(() => document.querySelector(".folder-tree-panel .panel-heading .status-pill")?.textContent);
      assert.strictEqual(lab, "Connected", "a connected storage reads Connected");
      console.log(`PASS A6 Files: offline VPS storage reads "${vps.pill}" while Lab is selected; Lab storage reads "Connected"`);
    });

    // A7 (Build 212 RC2 acceptance) Home's setup checklist read the Agent
    // Control reply of the computer selected before: after switching from an
    // online computer to an offline one it kept "Agent connected".
    await check("A7", async () => {
      await page.evaluate(async () => { await selectNode("lab"); window.showPage("agent-control"); await refreshAgentControl({ includeConfig: true }); });
      await waitFor(page, () => agentControlState?.selectedNodeId === "lab", null, "an Agent Control reply for Lab", 30000);
      await page.evaluate(() => { window.__qaLabAgentControlReply = agentControlState; });
      await page.evaluate(async () => { await selectNode("vps"); window.showPage("dashboard"); });
      await waitFor(page, () => getNodeVisualState(getSelectedNode()) === "offline", null, "VPS offline", 60000);
      await page.waitForTimeout(1500);
      const setup = await page.evaluate(() => {
        // The installed app kept Lab's reply for minutes (Agent Control polls
        // only while its page is open); a background refresh can replace it
        // here first, so put Lab's reply back to test that state exactly.
        if (agentControlState?.selectedNodeId !== "lab") agentControlState = window.__qaLabAgentControlReply;
        const item = getSetupHealthState().core.find((entry) => entry.title === "Agent connected");
        return { replyFor: agentControlState?.selectedNodeId || null, complete: item?.complete, detail: item?.detail, status: item?.status };
      });
      await shot(page, "a7-home-checklist-vps");
      assert.strictEqual(setup.replyFor, "lab", "the last Agent Control reply is still Lab's (the case under test)");
      assert.strictEqual(setup.complete, false, `the checklist does not mark the offline VPS's Agent connected (${setup.status}: ${setup.detail})`);
      assert.ok(!/can use the selected connection/.test(setup.detail || ""), `the detail does not claim a working connection (${setup.detail})`);
      console.log(`PASS A7 Home's checklist describes the offline VPS ("${setup.detail}"), not Lab's earlier reply`);
    });

    // A8 (Build 212 RC2 acceptance) "System metrics are unavailable." raised
    // for an offline computer stayed on screen after switching to an online one.
    await check("A8", async () => {
      // Start from a healthy Lab dashboard (the notice is raised once per failing computer).
      await page.evaluate(async () => { await selectNode("lab"); window.showPage("dashboard"); });
      await waitFor(page, () => latestSystemSnapshotNodeId === "lab" && systemMetricsToastNodeId === null, null, "Lab's metrics loaded", 60000);
      await page.evaluate(() => {
        window.__qaToasts = [];
        const original = window.showToast;
        window.showToast = function qaShowToast(message, tone) {
          window.__qaToasts.push({ at: Date.now(), message: String(message), node: getSelectedNodeId(), page: getActivePageName(), stack: String(new Error().stack || "").split("\n").slice(2, 5).join(" | ") });
          return original.call(this, message, tone);
        };
      });
      await page.evaluate(async () => { await selectNode("vps"); window.showPage("dashboard"); });
      await waitFor(page, () => window.__qaToasts.some((entry) => entry.message === "System metrics are unavailable."), null, "the metrics notice for the offline VPS", 30000);
      await page.evaluate(async () => { await selectNode("lab"); window.showPage("network"); });
      await waitFor(page, () => getNodeVisualState(getSelectedNode()) === "online", null, "back on Lab", 60000);
      const switchedAt = Date.now();
      await page.waitForTimeout(10000);
      // What is on screen, not the class: in RC2 the class was gone but a
      // filled [data-tone="error"] animation kept the toast at opacity 1.
      const onScreen = () => page.evaluate(() => {
        const element = document.querySelector("#toast");
        return { opacity: Number(getComputedStyle(element).opacity), text: element.textContent || "", tone: element.dataset.tone || "" };
      });
      const after = await page.evaluate((since) => window.__qaToasts.filter((entry) => entry.at >= since), switchedAt);
      const shown = await onScreen();
      await shot(page, "a8-toast-after-switch");
      if (after.length) console.log("toasts after the switch:", JSON.stringify(after.slice(0, 6)));
      assert.ok(!after.some((entry) => entry.message === "System metrics are unavailable."), "the notice is not raised again for Lab");
      assert.ok(!(shown.opacity > 0.05 && shown.text === "System metrics are unavailable."), `the VPS's metrics notice is off screen 10 s after switching to the online Lab (opacity ${shown.opacity})`);
      // Any error toast hides by itself.
      await page.evaluate(() => window.showToast("QA probe failed.", "error"));
      await page.waitForTimeout(500);
      const raised = await onScreen();
      assert.ok(raised.opacity > 0.9 && raised.tone === "error", `an error toast is shown (opacity ${raised.opacity})`);
      await page.waitForTimeout(8000);
      const later = await onScreen();
      assert.ok(later.opacity < 0.05, `an error toast hides after its duration (opacity ${later.opacity} after 8.5 s)`);
      console.log(`PASS A8 the metrics notice does not outlive the switch, and error toasts hide (opacity ${later.opacity})`);
    });

    // A9 (Build 214 RC1 acceptance) the bot token, project .zip and media
    // folder are required but live in Advanced options. With it closed, Create
    // server said "Enter the bot token to continue." and focused a field the
    // user could not see.
    await check("A9", async () => {
      await page.evaluate(async () => { await selectNode("lab"); window.showPage("marketplace"); });
      await waitFor(page, () => (marketplaceCatalog?.templates?.length || 0) > 0, null, "the Marketplace catalog", 60000);
      const cases = [
        ["discord-js", '[data-marketplace-field="botToken"]', /Enter the bot token/],
        ["node-app-import", "[data-marketplace-choose-application]", /\.zip/],
        ["jellyfin", '[data-marketplace-field="hostFolder"]', /Enter the media folder/],
        ["it-tools", null, null],
      ];
      for (const [templateId, selector, message] of cases) {
        // Build 216-A4: Create Server opens in the main window (it was its own window).
        await page.evaluate((id) => openCreateServerWorkspace(findMarketplaceTemplate(id)), templateId);
        const wizard = page;
        await waitFor(wizard, (id) => typeof marketplaceSelectedTemplateId !== "undefined" && marketplaceSelectedTemplateId === id && !document.querySelector("[data-marketplace-wizard]")?.hidden, templateId, `the ${templateId} setup`, 60000);
        const openedByApp = await wizard.evaluate(() => document.querySelector("[data-create-server-advanced]").open);
        if (!selector) {
          assert.strictEqual(openedByApp, false, `${templateId} has nothing to enter, so Advanced options stays closed`);
          await page.evaluate(() => { closeMarketplaceWizard(); return enterAddServer("browse"); });
          continue;
        }
        assert.strictEqual(openedByApp, true, `${templateId} opens Advanced options, where its required input is`);
        const state = await wizard.evaluate((sel) => {
          document.querySelector("[data-create-server-advanced]").open = false;
          document.querySelector('[data-marketplace-field="name"]').value = "Acceptance A9";
          const ok = window.validateCreateServerStep("configuration");
          const target = document.querySelector(sel);
          return { ok, message: document.querySelector("[data-marketplace-message]")?.textContent || "", visible: Boolean(target?.checkVisibility()), focused: document.activeElement === target };
        }, selector);
        await shot(wizard, `a9-${templateId}-missing-input`);
        await page.evaluate(() => { closeMarketplaceWizard(); return enterAddServer("browse"); });
        assert.strictEqual(state.ok, false, `${templateId} refuses to continue`);
        assert.match(state.message, message, `${templateId} says what is missing`);
        assert.ok(state.visible && state.focused, `${templateId}: the missing input is shown and focused (${JSON.stringify(state)})`);
      }
      console.log("PASS A9 a missing required input is shown and focused, never left inside closed Advanced options");
    });

    // A10-A15 (Build 219 RC5 acceptance)
    await check("A10", async () => {
      // Nothing here may reach this PC's real startup task.
      await app.evaluate(({ ipcMain }) => {
        globalThis.__qaAgentCalls = [];
        for (const name of ["start", "stop", "restart"]) {
          ipcMain.removeHandler(`agentControl:${name}`);
          ipcMain.handle(`agentControl:${name}`, () => { globalThis.__qaAgentCalls.push(name); return {}; });
        }
      });
      await page.evaluate(async () => { await selectNode("lab"); window.showPage("agent-control"); await refreshAgentControl({ includeConfig: true }); });
      await waitFor(page, () => agentControlState?.selectedNodeId === "lab" && Boolean(agentControlState.local), null, "an Agent Control reply for Lab", 30000);
      const clicked = await page.evaluate(() => {
        // This PC's Agent is set up but stopped, as it was in acceptance.
        const local = agentControlState.local;
        Object.assign(local, { running: false, state: "Offline", runtime: { ...(local.runtime || {}), connected: false, reachable: false, serviceState: "stopped" }, service: { ...(local.service || {}), supported: true, installed: true, valid: true, enabled: true, active: false, state: "ready" } });
        renderAgentBeginnerSummary(agentControlState);
        const card = [...document.querySelectorAll("[data-agent-beginner-summary] .agent-summary-card")].find((entry) => entry.textContent.includes("Local AnxHost Agent"));
        const button = card?.querySelector('[data-agent-summary-action="start"]');
        button?.click();
        return { found: Boolean(button), card: card?.textContent || "" };
      });
      assert.ok(clicked.found, `the card offers to start this PC's stopped Agent (${clicked.card})`);
      await page.waitForTimeout(2500);
      await shot(page, "a10-local-card");
      const calls = await app.evaluate(() => globalThis.__qaAgentCalls);
      assert.deepStrictEqual(calls, ["start"], "Start on the Local AnxHost Agent card starts this PC's Agent while Lab is selected");
      console.log("PASS A10 the Local AnxHost Agent card acts on this PC while another computer is selected");
    });

    await check("A11", async () => {
      await page.evaluate(async () => { await selectNode("lab"); window.showPage("agent-control"); await refreshAgentControl({ includeConfig: true }); });
      const labUrl = agent.url.replace(/^https?:\/\//, "");
      await waitFor(page, (url) => [...document.querySelectorAll('[data-agent-control-field="url"]')].some((field) => field.textContent.includes(url)), labUrl, "Lab's address in Agent Control", 30000);
      const read = (nodeId) => page.evaluate((id) => {
        // Read in the same task as the switch, before any reply can arrive.
        selectNode(id);
        return {
          target: (() => { const target = getAgentControlOverviewTarget(); return target?.nodeId || target?.targetType || null; })(),
          fields: [...document.querySelectorAll("[data-agent-control-field]")].map((field) => field.textContent),
        };
      }, nodeId);
      const vps = await read("vps");
      assert.ok(!vps.fields.some((text) => text.includes(labUrl)), `Lab's address is gone once VPS is selected (${vps.fields.join(" | ")})`);
      assert.notStrictEqual(vps.target, "lab", "a click right after the switch cannot reach Lab");
      await waitFor(page, () => agentControlState?.selectedNodeId === "vps", null, "an Agent Control reply for VPS", 60000);
      await shot(page, "a11-vps");
      const host = await read("application-host");
      assert.notStrictEqual(host.target, "vps", "a click right after switching to this PC cannot reach VPS");
      console.log("PASS A11 Agent Control leaves the computer selected before at once");
    });

    await check("A12", async () => {
      // The app itself is selected and this PC's Agent is down: nothing about it
      // was measured.
      await page.evaluate(async () => { await selectNode("application-host"); window.showPage("agent-control"); await refreshAgentControl({ includeConfig: true }); });
      await waitFor(page, () => agentControlState?.selectedNodeId === "application-host" && Boolean(agentControlState.local?.runtime), null, "an Agent Control reply for this PC", 60000);
      const shown = await page.evaluate(() => {
        const runtime = agentControlState.local.runtime;
        return {
          runtime: { reachable: runtime.reachable, cpu: runtime.cpu.usagePercent, latency: runtime.latencyMs, uptime: runtime.uptimeSeconds },
          text: document.querySelector('.page[data-page="agent-control"]')?.innerText || "",
        };
      });
      await shot(page, "a12-offline");
      assert.deepStrictEqual(shown.runtime, { reachable: false, cpu: null, latency: null, uptime: null }, "nothing was measured, so nothing is 0");
      const zero = shown.text.split("\n").find((line) => /^(0(\.0)?\s?%|0 ms|0 ?s)$/.test(line.trim()));
      assert.strictEqual(zero, undefined, `an Agent that is down shows no measured zeros (${zero})`);
      console.log("PASS A12 an Agent that is down shows no 0% CPU, 0 ms or 0 s");
    });

    await check("A13", async () => {
      const dialogs = await page.evaluate(async () => {
        const seen = [];
        const original = window.showToast;
        window.showToast = (message, tone) => { seen.push(String(message)); return original(message, tone); };
        const wasConnected = filesConnectionState.connected;
        filesConnectionState.connected = true;
        const result = {};
        try {
          for (const [name, open] of [["folder", createRemoteFolder], ["file", createRemoteFile]]) {
            const done = open();
            const overlay = [...document.querySelectorAll(".app-modal-backdrop")].at(-1);
            overlay.querySelector("[data-prompt-value]").value = "a/b";
            overlay.querySelector("[data-prompt-ok]").click();
            await Promise.resolve();
            const open2 = overlay.isConnected;
            const message = overlay.querySelector(".settings-field-error")?.textContent || "";
            overlay.querySelector(".settings-actions [data-prompt-cancel]")?.click();
            await done;
            result[name] = { stayedOpen: open2, message };
          }
        } finally {
          filesConnectionState.connected = wasConnected;
          window.showToast = original;
        }
        return { ...result, toasts: seen };
      });
      for (const name of ["folder", "file"]) {
        assert.ok(dialogs[name].stayedOpen && /without \//.test(dialogs[name].message), `an unusable ${name} name is refused in the dialog (${JSON.stringify(dialogs[name])})`);
      }
      assert.deepStrictEqual(dialogs.toasts, [], "cancelling raises no warning");
      console.log("PASS A13 New Folder and New File refuse a bad name in place and cancel silently");
    });

    await check("A14", async () => {
      const top = await page.evaluate(async () => {
        const scroller = document.querySelector(".main-content");
        window.showPage("settings");
        await new Promise((resolve) => setTimeout(resolve, 600));
        scroller.scrollTop = 500;
        const before = scroller.scrollTop;
        window.showPage("agent-control");
        return { before, after: scroller.scrollTop };
      });
      assert.ok(top.before > 0, "the page could be scrolled");
      const problems = top.after === 0 ? [] : [`the next page opened at ${top.after} px, not at its top`];
      const node = { id: "lab", displayName: "Lab" };
      const dialogs = await page.evaluate(async (source) => {
        const openers = {
          plan: () => createMarketplaceInstallPlanDialog({ id: "qa", displayName: "Minecraft Paper with a long display name" }, { downloads: [{ fileName: "server.jar", type: "direct", size: 0, url: "https://example.invalid/server.jar" }] }, { nodeLabel: "Lab" }),
          restart: () => createRestartScheduleDialog({ instance: { id: "qa", displayName: "Survival" } }),
          guide: () => openFirstServerGuide(),
          transfer: () => createWorkloadTransferTargetDialog({ sourceNode: source, targetNodes: [{ id: "vps", displayName: "VPS" }], instanceLabel: "Survival", defaultTargetInstanceId: "survival" }),
          access: () => createPublicAccessServiceModal({ id: "playit", name: "Playit.gg" }, {}),
        };
        const result = {};
        for (const [name, open] of Object.entries(openers)) {
          const before = new Set(document.querySelectorAll(".app-modal-backdrop"));
          open();
          await new Promise((resolve) => setTimeout(resolve, 200));
          const overlay = [...document.querySelectorAll(".app-modal-backdrop")].find((entry) => !before.has(entry));
          const close = overlay?.querySelector(".app-modal__close");
          const box = close?.getBoundingClientRect();
          const overlaps = [];
          overlay?.querySelectorAll(".app-modal__header *").forEach((element) => {
            const range = document.createRange();
            range.selectNodeContents(element);
            for (const rect of range.getClientRects()) {
              if (rect.width && rect.right > box.left && rect.left < box.right && rect.bottom > box.top && rect.top < box.bottom) overlaps.push(element.textContent.slice(0, 40));
            }
          });
          // Stacked: the title starts below the eyebrow, not beside it.
          const parts = [...(overlay?.querySelectorAll(".app-modal__header > *") || [])].map((element) => element.getBoundingClientRect());
          result[name] = { opened: Boolean(close), overlaps, stacked: parts.every((rect, index) => !index || rect.top >= parts[index - 1].bottom - 1), text: overlay?.innerText || "" };
          close?.click();
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return result;
      }, node);
      for (const [name, state] of Object.entries(dialogs)) {
        assert.ok(state.opened, `the ${name} dialog opened`);
        if (state.overlaps.length) problems.push(`the ${name} dialog's text is under its close button (${state.overlaps.join(" | ")})`);
        if (!state.stacked) problems.push(`the ${name} dialog's title and text are side by side`);
      }
      if (!/size unknown/.test(dialogs.plan.text)) problems.push("the plan shows a size nobody gave as 0 B");
      assert.deepStrictEqual(problems, []);
      console.log("PASS A14 pages open at the top; dialog text clears the close button; an unknown size says so");
    });

    await check("A15", async () => {
      await app.evaluate(({ ipcMain }) => {
        globalThis.__qaStatusCalls = [];
        ipcMain.removeHandler("agentControl:status");
        ipcMain.handle("agentControl:status", (_, payload = {}) => {
          globalThis.__qaStatusCalls.push(payload);
          return { helperRestore: { needed: true, reason: "stopped" } };
        });
      });
      await page.evaluate(() => { window.showPage("dashboard"); });
      await page.reload();
      await waitFor(page, () => securityState?.localOwnerAuthenticated === true, null, "signed in again", 60000);
      await waitFor(page, () => notificationState.items.some((item) => item.dedupKey === "agent:helper-restore"), null, "the Restore AnxHost Helper offer", 20000);
      const offer = await page.evaluate(() => ({ page: getActivePageName(), item: notificationState.items.find((item) => item.dedupKey === "agent:helper-restore") }));
      assert.notStrictEqual(offer.page, "agent-control", "the offer came without opening Agent Control");
      assert.match(offer.item.message, /could not start it again/, "it says the Helper is stopped");
      assert.deepStrictEqual(offer.item.actions, ["restoreHelper"]);
      const calls = await app.evaluate(() => globalThis.__qaStatusCalls.filter((payload) => payload?.only === "helper-restore").length);
      assert.strictEqual(calls, 1, "it is asked once per launch");
      console.log("PASS A15 Restore AnxHost Helper is offered after sign-in");
    });

    await check("A16", async () => {
      const problems = [];
      const visit = async (from, to) => {
        await page.evaluate(async (id) => { await selectNode(id); window.showPage("agent-control"); await refreshAgentControl({ includeConfig: true }); }, from);
        await waitFor(page, (id) => agentControlState?.selectedNodeId === id, from, `an Agent Control reply for ${from}`, 60000);
        const shown = await page.evaluate((id) => {
          selectNode(id);
          return {
            pill: document.querySelector("[data-agent-control-status]")?.textContent.trim(),
            dot: document.querySelector(".agent-status-dot")?.dataset.agentState,
            compatibility: document.querySelector("[data-agent-compatibility-card]")?.checkVisibility() ? document.querySelector("[data-agent-compatibility-card]").innerText.split("\n")[0] : "",
            fields: [...document.querySelectorAll("[data-agent-control-field]")].map((field) => field.textContent.trim()).filter((text) => text !== "Checking..."),
          };
        }, to);
        if (shown.pill !== "Checking" || shown.fields.length) problems.push(`${from} to ${to}: "${shown.pill}", ${shown.fields.slice(0, 4).join(" | ")}`);
        if (shown.compatibility) problems.push(`${from} to ${to}: the Compatibility card still says "${shown.compatibility}"`);
        if (shown.dot !== "offline") problems.push(`${from} to ${to}: the status dot is still "${shown.dot}"`);
        await waitFor(page, (id) => agentControlState?.selectedNodeId === id, to, `an Agent Control reply for ${to}`, 60000);
      };
      await visit("lab", "application-host");
      await visit("application-host", "lab");
      assert.deepStrictEqual(problems, [], "nothing is claimed before a reply for that computer");
      const settled = await page.evaluate(() => document.querySelector("[data-agent-control-status]")?.textContent.trim());
      assert.strictEqual(settled, "Connected", "and the reply for Lab is shown when it arrives");
      // Lab's reply takes 12 s; this PC's must not wait behind it.
      const waited = await page.evaluate(async () => {
        while (agentControlRefreshInFlight) await new Promise((resolve) => setTimeout(resolve, 20));
        const real = getDesktopApiState;
        let asked = null;
        let started = performance.now();
        window.getDesktopApiState = () => {
          const state = real();
          const list = async (payload) => {
            if (payload?.nodeId === "application-host") asked ??= Math.round(performance.now() - started);
            if (payload?.nodeId === "lab") await new Promise((resolve) => setTimeout(resolve, 12000));
            return state.api.agentControl.list(payload);
          };
          return { ...state, api: { ...state.api, agentControl: { ...state.api.agentControl, list } } };
        };
        try {
          refreshAgentControl();
          started = performance.now();
          selectNode("application-host");
          while ((agentControlState?.selectedNodeId !== "application-host" || performance.now() - started < 13000) && performance.now() - started < 60000) await new Promise((resolve) => setTimeout(resolve, 50));
          return { asked, after: agentControlState?.selectedNodeId };
        } finally { window.getDesktopApiState = real; }
      });
      assert.ok(waited.asked !== null && waited.asked < 8000, `this PC's Agent is asked without waiting for Lab's reply (asked after ${waited.asked} ms)`);
      assert.strictEqual(waited.after, "application-host", "and Lab's late reply is ignored");
      console.log("PASS A16 Agent Control waits for a reply about the new computer");
    });

    await check("A17", async () => {
      await app.evaluate(({ ipcMain }) => {
        globalThis.__qaAgentCalls = [];
        for (const name of ["start", "stop", "restart", "pairLocalAgent"]) {
          ipcMain.removeHandler(`agentControl:${name}`);
          ipcMain.handle(`agentControl:${name}`, () => { globalThis.__qaAgentCalls.push(name); return {}; });
        }
      });
      await page.evaluate(async () => { await selectNode("application-host"); window.showPage("agent-control"); await refreshAgentControl({ includeConfig: true }); });
      await waitFor(page, () => agentControlState?.selectedNodeId === "application-host" && Boolean(agentControlState.local?.runtime), null, "an Agent Control reply for this PC", 60000);
      const asked = [];
      for (const action of ["restart", "rotateToken"]) {
        asked.push(await page.evaluate(async (name) => {
          const before = new Set(document.querySelectorAll(".app-modal-backdrop"));
          const done = runAgentControlAction(name, { target: "local" });
          await new Promise((resolve) => setTimeout(resolve, 400));
          const dialog = [...document.querySelectorAll(".app-modal-backdrop")].find((entry) => !before.has(entry));
          const text = dialog?.innerText || "";
          dialog?.querySelector(".app-modal__close")?.click();
          await done;
          return { name, text };
        }, action));
      }
      const calls = await app.evaluate(() => globalThis.__qaAgentCalls);
      assert.deepStrictEqual(calls, [], "nothing is restarted before the question is answered");
      for (const { name, text } of asked) assert.match(text, /Servers the Local Agent runs/, `${name} says what happens to this PC's servers (${text})`);
      // The next reply was read while the Agent still ran, and it arrives after
      // Stop has finished: the page polls every 3 s, so this happens often.
      // Polling is off here only so that this one reply is in flight, not another.
      const stoppedReply = await page.evaluate(async () => {
        clearInterval(agentControlPollTimer);
        while (agentControlRefreshInFlight) await new Promise((resolve) => setTimeout(resolve, 20));
        // This checkout's app sees the PC's real startup task, which isn't its own,
        // so it calls the state "unknown". What our own stopped task reads as is S7
        // in agent-control-foreign-task-stop-smoke.
        const stopped = (agent) => agent && { ...agent, runtime: { ...agent.runtime, serviceState: "stopped" } };
        return { ...agentControlState, local: stopped(agentControlState.local), activeAgent: stopped(agentControlState.activeAgent) };
      });
      const ranBefore = (agent) => agent && { ...agent, runtime: { ...agent.runtime, connected: true, reachable: true, serviceState: "running", latencyMs: 15, uptimeSeconds: 120 } };
      await app.evaluate(({ ipcMain }, replies) => {
        let first = true;
        ipcMain.removeHandler("agentControl:list");
        ipcMain.handle("agentControl:list", async () => {
          if (!first) return replies.stopped;
          first = false;
          await new Promise((resolve) => setTimeout(resolve, 2500));
          return replies.running;
        });
      }, { stopped: stoppedReply, running: { ...stoppedReply, local: ranBefore(stoppedReply.local), activeAgent: ranBefore(stoppedReply.activeAgent) } });
      const after = await page.evaluate(async () => {
        // A reading from a second ago, as while the Agent was still running.
        const local = agentControlState.local;
        agentControlLastRuntimeSnapshot = { owner: local.nodeId || local.targetType || "local-agent", runtime: { ...local.runtime, connected: true, reachable: true, serviceState: "running", latencyMs: 15, uptimeSeconds: 120 }, timestamp: Date.now() };
        refreshAgentControl();
        const before = new Set(document.querySelectorAll(".app-modal-backdrop"));
        const finished = agentControlActionsFinished;
        const done = runAgentControlAction("stop", { target: "local" });
        await new Promise((resolve) => setTimeout(resolve, 400));
        const dialog = [...document.querySelectorAll(".app-modal-backdrop")].find((entry) => !before.has(entry));
        [...dialog.querySelectorAll("button")].find((button) => button.textContent.trim() === "Continue").click();
        const read = (name) => document.querySelector(`[data-agent-control-field="${name}"]`)?.textContent.trim();
        // The next reply is seconds away when the action ends.
        while (agentControlActionsFinished === finished) await new Promise((resolve) => setTimeout(resolve, 5));
        // Other parts of the app redraw the page in the meantime.
        refreshAgentControlEligibility();
        const ended = { process: read("pid"), latency: read("latency"), pill: document.querySelector("[data-agent-control-status]")?.textContent.trim() };
        await done;
        return { ended, process: read("pid"), latency: read("latency") };
      });
      assert.deepStrictEqual(after.ended, { process: "Checking...", latency: "Checking...", pill: "Checking" }, "nothing from before the stop is shown while the next reply is on its way");
      delete after.ended;
      assert.deepStrictEqual(await app.evaluate(() => globalThis.__qaAgentCalls), ["stop"]);
      assert.deepStrictEqual(after, { process: "Stopped", latency: "Unavailable" }, "a stopped Agent is not shown as running");
      console.log("PASS A17 Restart and Rotate Token ask first; a stopped Agent reads Stopped");
    });

    await check("A18", async () => {
      const next = await page.evaluate(async () => {
        await selectNode("lab");
        const read = (state) => { dockerWorkspaceState = state; return getFriendlyDashboardState().next.title; };
        const saved = getOnboardingAgentSummary;
        window.getOnboardingAgentSummary = () => ({ status: "Connected" });
        try {
          return {
            never: read(null),
            unknown: read({ key: "unknown", ready: false }),
            stopped: read({ key: "daemon-stopped", ready: false }),
            missing: read({ key: "not-installed", ready: false }),
          };
        } finally { window.getOnboardingAgentSummary = saved; dockerWorkspaceState = null; }
      });
      for (const name of ["never", "unknown", "stopped"]) assert.notStrictEqual(next[name], "Install Docker", `Docker ${name}: nothing says it is missing (${JSON.stringify(next)})`);
      assert.strictEqual(next.missing, "Install Docker", "it is suggested when a check found it missing");
      console.log("PASS A18 Install Docker is suggested only when Docker was found missing");
    });

    await check("A19", async () => {
      const shown = await page.evaluate(() => {
        const item = createAlertItem({ id: "a", condition: "node-offline", severity: "critical", target: "vps", title: "Node offline", message: "Node vps is offline; it is not reporting as online." });
        const backup = createAlertItem({ id: "b", condition: "backup-age", severity: "warning", target: "vps/survival", title: "Backup age exceeded", message: "Newest backup for survival on vps is 91 day(s) old (policy 30 day(s))." });
        return {
          alert: item.textContent, label: item.getAttribute("aria-label"), backup: backup.textContent,
          retention: formatBackupPolicyVerdict({ retentionPolicyMet: false, retentionPolicyReason: "backup_age_exceeds_max_age_days" }),
          token: [...document.querySelectorAll('[data-agent-control-section="token"] .agent-section-grid > div')].map((entry) => `${entry.querySelector("span").textContent}:${entry.querySelector("strong").dataset.agentControlField || entry.querySelector("strong").dataset.agentLifecycleField || ""}`),
        };
      });
      assert.ok(shown.alert.includes("Node VPS is offline") && !/\bvps\b/.test(shown.alert) && !/\bvps\b/.test(shown.label), `the alert names VPS (${shown.alert})`);
      assert.ok(shown.backup.includes("survival on VPS is 91"), `the backup alert names VPS (${shown.backup})`);
      assert.ok(!/_/.test(shown.retention) && /older than/.test(shown.retention), `the retention reason is a sentence (${shown.retention})`);
      assert.ok(shown.token.includes("Device ID:deviceId") && !shown.token.some((entry) => entry.endsWith(":clients")), `Rotate Token shows the device ID (${shown.token.join(", ")})`);
      console.log("PASS A19 alerts, retention and Rotate Token say what they mean");
    });

    await check("A20", async () => {
      await app.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler("docker:getSnapshot");
        ipcMain.handle("docker:getSnapshot", async () => {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          return { installed: true, daemonRunning: true, containers: [{ id: "a", name: "a", state: "running" }], summary: { runningContainers: 20, stoppedContainers: 3, totalContainers: 23, images: 78, volumes: 13 } };
        });
      });
      const tile = () => page.evaluate(() => ({ count: document.querySelector('[data-field="dockerSummaryContainers"]').textContent.trim(), status: document.querySelector('[data-field="dockerSummaryStatus"]').textContent.trim() }));
      await page.evaluate(async () => { await selectNode("application-host"); window.showPage("dashboard"); await selectNode("lab"); });
      const before = await page.evaluate(() => {
        // Docker was not read for this computer, the server list was.
        const saved = [latestDockerSnapshot, dockerWorkspaceState];
        latestDockerSnapshot = null; dockerWorkspaceState = null;
        latestInstancesSnapshotNodeId = getSelectedNodeId();
        latestInstancesSnapshot = { instances: [{ id: "one", state: "Stopped" }] };
        const detail = getFriendlyDashboardState().services.detail;
        [latestDockerSnapshot, dockerWorkspaceState] = saved;
        return detail;
      });
      assert.ok(!/container/.test(before), `no containers are counted before Docker was read ("${before}")`);
      await waitFor(page, () => document.querySelector('[data-field="dockerSummaryContainers"]').textContent.trim() === "20 / 23", null, "Home to read Docker after a switch", 15000);
      // Switched on another page, then Home opened.
      await page.evaluate(async () => { window.showPage("settings"); await selectNode("application-host"); await selectNode("lab"); window.showPage("dashboard"); });
      await waitFor(page, () => document.querySelector('[data-field="dockerSummaryContainers"]').textContent.trim() === "20 / 23", null, "Home to read Docker when it is opened", 15000);
      const after = await tile();
      assert.ok(!/Switching/.test(after.status), `no switch message is left over ("${after.status}")`);
      console.log("PASS A20 Home shows the selected computer's containers, or none");
    });

    await check("A21", async () => {
      await page.evaluate(async () => { await selectNode("lab"); window.showPage("instances"); });
      await waitFor(page, () => !instancesRequestInFlight && getInstances().length > 0, null, "Lab's servers", 60000);
      const listed = await page.evaluate(() => {
        stopInstancesPagePolling();
        return JSON.parse(JSON.stringify(latestInstancesSnapshot));
      });
      const server = { id: "qa-slow-list", displayName: "Slow list", type: "custom", game: "Custom", state: "Stopped", command: "node", args: ["server.js"], ports: [] };
      await app.evaluate(({ ipcMain }, { listed: base, server: entry }) => {
        const qa = globalThis.__qaList = { state: "Stopped", delayNext: 0 };
        ipcMain.removeHandler("instances:list");
        ipcMain.handle("instances:list", async () => {
          const state = qa.state;
          const delay = qa.delayNext;
          qa.delayNext = 0;
          if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
          return { ...base, instances: [{ ...entry, state }] };
        });
        ipcMain.removeHandler("instances:start");
        ipcMain.handle("instances:start", () => { qa.state = "Running"; return { ...entry, state: "Running" }; });
      }, { listed, server });
      await page.evaluate(() => refreshInstances());
      await waitFor(page, () => Boolean(document.querySelector('tr[data-instance-id="qa-slow-list"] [data-instance-row-action="start"]')), null, "the test server's row");
      const usable = () => page.evaluate(() => ({
        reading: instancesRequestInFlight,
        start: !document.querySelector('tr[data-instance-id="qa-slow-list"] [data-instance-row-action="start"]').disabled,
        create: !document.querySelector('[data-instance-action="create"]').disabled,
        refresh: [...document.querySelectorAll('[data-instance-action="refresh"]')].every((button) => !button.disabled),
      }));
      // The read made when the page opens, then one made by the page's own poll.
      for (const background of [false, true]) {
        await app.evaluate(() => { globalThis.__qaList.delayNext = 6000; });
        await page.evaluate((value) => { refreshInstances({ background: value }); }, background);
        const shown = await usable();
        assert.deepStrictEqual({ reading: shown.reading, start: shown.start, create: shown.create }, { reading: true, start: true, create: true }, `Start and Create Server stay usable during ${background ? "a background" : "the page's"} read`);
        if (background) assert.strictEqual(shown.refresh, true, "Refresh does too");
        else await waitFor(page, () => !instancesRequestInFlight, null, "the page's read to end");
      }
      // Start while that list, read before it, is still on its way.
      await page.locator('tr[data-instance-id="qa-slow-list"] [data-instance-row-action="start"]').click();
      await waitFor(page, () => !instanceActionRequestInFlight && findInstance("qa-slow-list")?.state === "Running", null, "the server to read Running", 5000);
      const states = await page.evaluate(async () => {
        const seen = new Set();
        const end = performance.now() + 7000;
        while (performance.now() < end) { seen.add(findInstance("qa-slow-list")?.state); await new Promise((resolve) => setTimeout(resolve, 50)); }
        return { seen: [...seen], reading: instancesRequestInFlight, loading: document.querySelector('[data-page="instances"]').getAttribute("aria-busy") };
      });
      assert.deepStrictEqual(states, { seen: ["Running"], reading: false, loading: "false" }, "the older list never puts Stopped back");
      console.log("PASS A21 servers can be started while the list is being read");
    });

    const unexpected = errors.filter((message) => !/ResizeObserver loop/.test(message));
    if (unexpected.length) failures.push(`renderer errors: ${unexpected.join(" | ")}`);
    if (failures.length) throw new Error(`${failures.length} check(s) failed:\n  ${failures.join("\n  ")}`);
    console.log(`Acceptance fixes UI QA: ${only.size || 21} checks passed. Screenshots: ${shotsDir}`);
  } finally {
    await Promise.race([app.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 15000))]);
    await agent.stop().catch(() => {});
  }
}

main().then(() => process.exit(0)).catch((error) => {
  console.error("FAILED:", error.message || error);
  process.exit(1);
});
