#!/usr/bin/env node
// Build 218-C/E UI QA, in the real app with an isolated profile and config.
// The updater's real status events are sent to the window, as phase9-ui-qa
// does; nothing is downloaded or installed.
//   UH1 Settings > Updates opens on a plain status; technical details are
//       folded but still there (the Phase 9 verification row included)
//   UH2 an available update answers what, why, servers, data, time,
//       permission and failure, and offers Download
//   UH3 a download shows real progress (aria-valuenow) and a Cancel button
//   UH4 a cancelled download reads "cancelled", hides Cancel, and is no error
//   UH5 a corrupted download shows what happened, what to do, and keeps the
//       raw error under Technical details
//   UH6 Agents and history load from the real IPC (owner unlocked)
//   UH7 the update dialog answers the same questions before installing
//   UH8 no horizontal overflow in Dark and Light themes
// Screenshots go to UPDATE_HUB_SHOTS (default: a temporary folder).
"use strict";

const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { _electron: electron } = require("playwright-core");
const { createIsolatedQaEnv } = require("./test-helpers/isolated-qa-env");

const root = path.resolve(__dirname, "..");
const shotsDir = process.env.UPDATE_HUB_SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), "anx-update-hub-shots-"));
const results = [];

async function waitFor(page, predicate, arg, label, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await page.evaluate(predicate, arg).catch(() => false)) return;
    await page.waitForTimeout(200);
  }
  throw new Error(`timed out waiting for ${label}`);
}

async function sendUpdateStatus(app, message) {
  await app.evaluate(({ BrowserWindow }, payload) => {
    BrowserWindow.getAllWindows()[0].webContents.send("updates:status", payload);
  }, message);
}

async function step(id, name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`PASS ${id} ${name}`);
  } catch (error) {
    results.push(false);
    console.error(`FAIL ${id} ${name}: ${error.message}`);
  }
}

const hubText = (page, selector) => page.evaluate((sel) => document.querySelector(sel)?.textContent?.trim() || "", selector);

async function main() {
  const qa = createIsolatedQaEnv("anx-update-hub-qa-config-");
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "anx-update-hub-qa-profile-"));
  const env = { ...process.env, ...qa.env, ANXOS_QA_MODE: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  for (const key of Object.keys(env)) if (key.startsWith("VSCODE_")) delete env[key];
  const app = await electron.launch({ args: [`--user-data-dir=${userData}`, "--no-sandbox", root, "--qa-mode"], env });
  const errors = [];
  try {
    const page = await app.firstWindow();
    page.on("pageerror", (error) => errors.push(error.message));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 960));
    await waitFor(page, () => typeof window.showPage === "function", null, "renderer", 60000);
    const welcome = page.locator("[data-onboarding-welcome]");
    await welcome.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
    if (await welcome.isVisible().catch(() => false)) await page.locator('[data-onboarding-welcome] [data-onboarding-action="skip"]').click();
    const useDevice = page.getByRole("button", { name: "Use this device" }).first();
    if (await useDevice.isVisible().catch(() => false)) await useDevice.click();
    const testPassword = `Qa-${crypto.randomBytes(12).toString("hex")}-Zz9!`;
    const unlocked = await page.evaluate(async (password) => {
      const security = window.anxhub?.security || window.anx?.security;
      const setup = await security.setupAdmin({ username: "qa-owner", password, passwordConfirm: password }).catch((error) => ({ error: error?.message }));
      const login = await security.login({ username: "qa-owner", password }).catch((error) => ({ error: error?.message }));
      return { setupError: setup?.error || null, loginError: login?.error || null };
    }, testPassword);
    assert.ok(!unlocked.setupError && !unlocked.loginError, "QA owner unlock failed");
    await page.reload();
    await waitFor(page, () => typeof window.showPage === "function", null, "app after unlock", 60000);
    if (await useDevice.isVisible().catch(() => false)) await useDevice.click();
    // The startup check may show the update dialog; close it before starting.
    await page.evaluate(() => { if (typeof setUpdateModalVisible === "function") setUpdateModalVisible(false); });

    await step("UH1", "Settings > Updates opens on a plain status, technical details folded", async () => {
      await page.evaluate(() => { window.showPage("settings"); setActiveSettingsCategory("updates"); });
      await waitFor(page, () => {
        const hub = document.querySelector("[data-update-hub]");
        return hub && hub.getBoundingClientRect().height > 0;
      }, null, "update hub", 20000);
      const state = await page.evaluate(() => ({
        headline: document.querySelector("[data-update-hub-headline]")?.textContent.trim(),
        technicalOpen: document.querySelector("[data-update-hub-technical]")?.open,
        verification: document.querySelector("[data-update-verification]")?.textContent.trim(),
      }));
      assert(state.headline && state.headline.length > 5, `headline: ${state.headline}`);
      assert.strictEqual(state.technicalOpen, false);
      assert(state.verification, "the Phase 9 verification row is kept");
    });

    const latest = {
      hasUpdate: true, skipped: false, latestVersion: "Version 2.0 Build 990 Private Alpha", latestReleaseVersion: "2.0", latestBuild: 990,
      currentBuild: 218, installedChannel: "Private Alpha", releaseNotes: "## Build 990\n\n- Everything you need to know about this release in one line.",
      asset: { name: "AnxOS-Control-Center-Setup-2.0-build990.exe", size: 440 * 1024 * 1024 },
    };

    await step("UH2", "an available update answers the ISTU questions and offers Download", async () => {
      await sendUpdateStatus(app, { type: "available", notify: false, update: latest, state: { status: "available", latest, logs: [] } });
      await waitFor(page, () => document.querySelector("[data-update-hub]")?.dataset.updateHubState === "available", null, "available", 10000);
      const view = await page.evaluate(() => ({
        headline: document.querySelector("[data-update-hub-headline]").textContent.trim(),
        facts: [...document.querySelectorAll("[data-update-hub-facts] dt")].map((node) => node.textContent.trim()),
        download: !document.querySelector('[data-update-hub] [data-update-action="download"]').hidden,
      }));
      assert.strictEqual(view.headline, "Build 990 is available");
      assert.deepStrictEqual(view.facts, ["What is updated", "Why update", "Your servers", "Your data", "How long", "Permission", "If it fails"]);
      assert.strictEqual(view.download, true);
      await page.screenshot({ path: path.join(shotsDir, "uh2-available-dark.png") });
    });

    await step("UH3", "a download shows real progress and Cancel", async () => {
      await sendUpdateStatus(app, { type: "download-progress", progress: { percent: 37, receivedBytes: 163 * 1024 * 1024, totalBytes: 440 * 1024 * 1024 }, state: { status: "downloading", downloadInFlight: true, latest, progress: { percent: 37, receivedBytes: 163 * 1024 * 1024, totalBytes: 440 * 1024 * 1024 }, logs: [] } });
      await waitFor(page, () => !document.querySelector("[data-update-hub-progress]").hidden, null, "progress", 10000);
      const view = await page.evaluate(() => ({
        now: document.querySelector("[data-update-hub-bar]").getAttribute("aria-valuenow"),
        text: document.querySelector("[data-update-hub-progress-text]").textContent,
        cancel: !document.querySelector('[data-update-hub] [data-update-action="cancel"]').hidden,
      }));
      assert.strictEqual(view.now, "37");
      assert.match(view.text, /^37% · 163 MB of 440 MB$/);
      assert.strictEqual(view.cancel, true);
      await page.screenshot({ path: path.join(shotsDir, "uh3-downloading.png") });
    });

    await step("UH4", "a cancelled download reads cancelled, hides Cancel, and is no error", async () => {
      await sendUpdateStatus(app, { type: "download-cancelled", state: { status: "cancelled", error: null, latest, logs: [] } });
      await waitFor(page, () => document.querySelector("[data-update-hub]")?.dataset.updateHubState === "cancelled", null, "cancelled", 10000);
      const view = await page.evaluate(() => ({
        headline: document.querySelector("[data-update-hub-headline]").textContent.trim(),
        tone: document.querySelector("[data-update-hub-status]").dataset.tone,
        cancel: document.querySelector('[data-update-hub] [data-update-action="cancel"]').hidden,
        progress: document.querySelector("[data-update-hub-progress]").hidden,
      }));
      assert.strictEqual(view.headline, "Download cancelled");
      assert.strictEqual(view.tone, "info");
      assert.strictEqual(view.cancel, true);
      assert.strictEqual(view.progress, true);
    });

    await step("UH5", "a corrupted download explains itself and keeps the raw error under Details", async () => {
      await sendUpdateStatus(app, { type: "download-error", message: "Update checksum verification failed.", state: { status: "error", error: "Update checksum verification failed.", latest, logs: [] } });
      await waitFor(page, () => document.querySelector("[data-update-hub]")?.dataset.updateHubState === "error", null, "error", 10000);
      await page.evaluate(() => { if (typeof setUpdateModalVisible === "function") setUpdateModalVisible(false); });
      const view = await page.evaluate(() => ({
        headline: document.querySelector("[data-update-hub-headline]").textContent.trim(),
        steps: [...document.querySelectorAll("[data-update-hub-recovery-steps] li")].map((node) => node.textContent),
        technical: document.querySelector("[data-update-hub-technical-error]").textContent,
        technicalInDetails: Boolean(document.querySelector("[data-update-hub-technical] [data-update-hub-technical-error]")),
        retry: document.querySelector('[data-update-hub] [data-update-action="download"]').textContent.trim(),
      }));
      assert.strictEqual(view.headline, "The update didn't pass its safety check");
      assert(view.steps.length >= 2, "recovery steps");
      assert.match(view.technical, /checksum verification failed/);
      assert.strictEqual(view.technicalInDetails, true);
      assert.strictEqual(view.retry, "Download again");
      await page.screenshot({ path: path.join(shotsDir, "uh5-error.png") });
    });

    await step("UH6", "Agents and history load from the real IPC", async () => {
      await page.evaluate(() => refreshUpdateHubDetails());
      const view = await page.evaluate(() => ({
        summary: document.querySelector("[data-update-hub-agents-summary]").textContent.trim(),
        history: document.querySelectorAll("[data-update-hub-history] li").length,
      }));
      assert.notStrictEqual(view.summary, "Open this page to see each computer's Agent.");
      assert(!/couldn't be read|not available in this build/.test(view.summary), view.summary);
      assert(view.history >= 1, "history list renders (an entry or the empty line)");
      console.log(`INFO agents: ${view.summary}`);
    });

    await step("UH7", "the update dialog answers the same questions before installing", async () => {
      await page.evaluate((update) => { latestUpdateInfo = update; renderUpdateModal("available"); }, latest);
      const view = await page.evaluate(() => ({
        facts: [...document.querySelectorAll("[data-update-modal-facts] dt")].map((node) => node.textContent.trim()),
        cancelHidden: document.querySelector('[data-update-modal] [data-update-action="cancel"]').hidden,
      }));
      assert.deepStrictEqual(view.facts, ["Why update", "Your servers", "Your data", "How long", "Permission", "If it fails"]);
      assert.strictEqual(view.cancelHidden, true);
      await page.screenshot({ path: path.join(shotsDir, "uh7-dialog.png") });
      await page.evaluate(() => setUpdateModalVisible(false));
    });

    await step("UH8", "no horizontal overflow in Dark and Light", async () => {
      await sendUpdateStatus(app, { type: "available", notify: false, update: latest, state: { status: "available", latest, logs: [] } });
      for (const theme of ["dark", "light"]) {
        await page.evaluate(async (value) => { await saveSettingsPatch({ "appearance.theme": value }); }, theme);
        await waitFor(page, (value) => document.documentElement.dataset.theme === value, theme, `${theme} theme`, 10000);
        await page.evaluate(() => { window.showPage("settings"); setActiveSettingsCategory("updates"); });
        await page.waitForTimeout(300);
        const overflow = await page.evaluate(() => {
          const hub = document.querySelector("[data-update-hub]");
          return [hub, ...hub.querySelectorAll("*")].filter((node) => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== "hidden").map((node) => node.className || node.tagName).slice(0, 5);
        });
        assert.deepStrictEqual(overflow, [], `${theme}: ${overflow.join(", ")}`);
        await page.screenshot({ path: path.join(shotsDir, `uh8-${theme}.png`) });
      }
      await page.evaluate(async () => { await saveSettingsPatch({ "appearance.theme": "dark" }); });
    });

    await step("UH9", "Update Agents… opens Agent Control > Updates, where Agent updates run", async () => {
      await page.evaluate(() => { window.showPage("settings"); setActiveSettingsCategory("updates"); });
      await page.locator("[data-update-hub-open-agents]").click();
      await waitFor(page, () => {
        const panel = document.querySelector('[data-agent-control-section="updates"]');
        return panel && !panel.hidden && panel.getBoundingClientRect().height > 0;
      }, null, "Agent Control > Updates", 10000);
    });

    await step("UH10", "a confirmation with ISTU impact lists its rows in the shared order, and Escape still cancels", async () => {
      const pending = page.evaluate(() => createSecurityConfirmation({
        title: "Restart the Agent on Node 01?",
        message: "Fixture.",
        impact: { ifFails: "Start it again.", computer: "Node 01", servers: "Servers it runs stop.", what: "Restarts the Agent." },
        details: [["Method", "SSH"]],
        confirmLabel: "Restart Agent",
      }));
      // The confirmation is the newest overlay appended to <body>.
      const newest = () => [...document.querySelectorAll("body > .app-modal-backdrop")].pop();
      await waitFor(page, `(${newest})()?.querySelector("[data-confirm-ok]")`, null, "confirmation", 10000);
      let labels = [];
      try {
        labels = await page.evaluate(`[...(${newest})().querySelectorAll(".app-modal__details dt")].map((node) => node.textContent)`);
        await page.waitForTimeout(500);
        const opacity = await page.evaluate(`(() => { const modal = (${newest})().querySelector(".app-modal"); return [getComputedStyle((${newest})()).opacity, getComputedStyle(modal).opacity, getComputedStyle(modal).backgroundColor].join(" / "); })()`);
        console.log(`INFO confirmation backdrop/dialog opacity and background: ${opacity}`);
        await page.screenshot({ path: path.join(shotsDir, "uh10-impact-confirmation.png") });
      } finally {
        await page.keyboard.press("Escape");
      }
      assert.strictEqual(await pending, null, "Escape cancels: nothing is confirmed");
      assert.deepStrictEqual(labels, ["What happens", "Computer", "Servers", "If it fails", "Method"]);
    });

    assert.deepStrictEqual(errors, [], `page errors: ${errors.join(" | ")}`);
  } finally {
    await app.close().catch(() => {});
    console.log(`Screenshots: ${shotsDir}`);
  }
  const failed = results.filter((ok) => !ok).length;
  console.log(`${results.length - failed}/${results.length} passed`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
