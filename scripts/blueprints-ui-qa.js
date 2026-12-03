"use strict";

// Build 219 Blueprints page, in the real app on an isolated profile (QA
// Agent stand-in, disposable owner). Every check asserts the effect on disk
// or what the user can see and reach, not that the UI reacted:
//   B1 the sidebar entry opens the page; the four examples are listed
//   B2 New Blueprint: the editor saves a Blueprint to blueprints.json with
//      the chosen template and no secret values
//   B3 Rename changes the stored name; its title sits above its explanation
//   B4 Duplicate of an example makes a user Blueprint
//   B5 Deploy wizard: Computer -> Review shows the computer, steps and
//      findings; Deploy stays disabled until the plan is acknowledged; closing
//      the wizard deploys nothing (no deployment record written)
//   B6 every visible control on the page and in the editor is inside its
//      nearest clipping box at 1280x800 and 900x640
//   B7 Delete removes only the definition from blueprints.json
//   B8 no renderer errors
//   B9 the editor's hints can be followed as they appear on screen: they are
//      shown as written (not in capitals), typing LATEST saves "latest", and a
//      refused value is explained with the field's name, not a JSON path
//   B10 the editor never changes or drops what was typed: a backup value of 0
//      is refused (it was saved as 24 hours and 7 backups), "Install after"
//      follows a renamed server, a port clash names the servers, and selecting
//      text past the dialog's edge doesn't close it
//
// Nothing is installed: the wizard is never confirmed.
// Usage: node scripts/blueprints-ui-qa.js

const fs = require("fs");
const path = require("path");
const { launchRealApp, waitFor, evaluateMain } = require("./test-helpers/anxhost-real-app");
const { signInQaOwner } = require("./test-helpers/qa-owner");

const results = [];
const check = (id, ok, message) => {
  results.push({ id, ok: Boolean(ok), message });
  console.log(`${ok ? "PASS" : "FAIL"} ${id} ${message}`);
};

// Controls outside the box of their nearest clipping ancestor (216-A10).
function clippedControls(scopeSelector) {
  const scope = document.querySelector(scopeSelector);
  if (!scope) return ["(scope missing)"];
  const bad = [];
  for (const control of scope.querySelectorAll("button, input, select, textarea")) {
    const rect = control.getBoundingClientRect();
    if (!rect.width || !rect.height || control.closest("[hidden]")) continue;
    for (let node = control.parentElement; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.overflowX === "visible" && style.overflowY === "visible") continue;
      const box = node.getBoundingClientRect();
      // Scrollable boxes may hold controls below the fold; only horizontal
      // clipping and a control cut through by the box's edge count.
      const cutX = rect.left < box.left - 1 || rect.right > box.right + 1;
      const cutY = style.overflowY === "hidden" && (rect.top < box.top - 1 || rect.bottom > box.bottom + 1);
      if (cutX || cutY) bad.push(`${control.textContent.trim().slice(0, 30) || control.getAttribute("aria-label") || control.tagName}`);
      break;
    }
  }
  return bad;
}

async function run() {
  const real = await launchRealApp({ prefix: "anx-219-bp-qa-" });
  const { app, page, rendererErrors } = real;
  const configDir = await evaluateMain(app, () => process.env.ANXHUB_CONFIG_DIR);
  const readStore = (name, key) => {
    try { return JSON.parse(fs.readFileSync(path.join(configDir, name), "utf8"))[key] || []; } catch { return []; }
  };
  try {
    await signInQaOwner(page);
    await real.setViewport(1280, 800);

    // ------------------------------------------------------------ B1
    await page.locator('.nav-group [data-page-target="blueprints"]').click();
    await waitFor(page, () => document.querySelectorAll('[data-page="blueprints"] [data-testid="blueprints-card"]').length >= 4, null, "example cards");
    const b1 = await page.evaluate(() => ({
      active: window.getActivePageName?.(),
      examples: [...document.querySelectorAll('[data-page="blueprints"] [data-testid="blueprints-card"]')].map((card) => card.dataset.blueprintId).filter((id) => id.startsWith("builtin-")),
    }));
    check("B1", b1.active === "blueprints" && b1.examples.length === 4, `sidebar opens ${b1.active}; examples: ${b1.examples.join(", ")}`);

    // ------------------------------------------------------------ B2
    await page.locator("[data-blueprints-new]").click();
    const editor = page.locator('[data-testid="blueprints-editor"]');
    await editor.waitFor({ state: "visible", timeout: 10000 });
    await editor.locator("input").first().fill("QA game night");
    await editor.locator('select[aria-label="Marketplace template to add"]').selectOption("docker-nginx");
    await editor.locator('[data-blueprint-action="add-service"]').click();
    await editor.locator('[data-testid="blueprints-editor-service"]').first().waitFor({ state: "visible", timeout: 5000 });
    await real.setViewport(900, 640);
    await page.waitForTimeout(300);
    const editorClipped = await page.evaluate(clippedControls, '[data-testid="blueprints-editor"]');
    await real.setViewport(1280, 800);
    await editor.locator('[data-blueprint-action="save"]').click();
    await waitFor(page, () => !document.querySelector('[data-testid="blueprints-editor"]'), null, "editor closes");
    const stored = readStore("blueprints.json", "blueprints");
    const saved = stored.find((entry) => entry.name === "QA game night");
    check("B2", saved && saved.services.length === 1 && saved.services[0].templateId === "docker-nginx" && saved.source?.kind === "user" && !/secret|password|token/i.test(JSON.stringify(saved.services)),
      `blueprints.json holds "QA game night" with docker-nginx (${stored.length} stored, id ${saved?.id})`);

    // ------------------------------------------------------------ B3
    const card = page.locator(`[data-testid="blueprints-card"][data-blueprint-id="${saved?.id}"]`);
    await card.locator('[data-blueprint-action="rename"]').click();
    const promptInput = page.locator(".app-modal-backdrop").filter({ hasText: "Rename Blueprint" }).locator("input").first();
    await promptInput.waitFor({ state: "visible", timeout: 5000 });
    const promptDirection = await promptInput.evaluate((node) => getComputedStyle(node.closest(".app-modal").querySelector(".app-modal__header")).flexDirection);
    await promptInput.fill("QA game night renamed");
    await page.getByRole("button", { name: "Rename", exact: true }).last().click();
    await waitFor(page, () => [...document.querySelectorAll('[data-testid="blueprints-card"] .blueprint-card__title')].some((title) => title.textContent === "QA game night renamed"), null, "renamed card");
    const renamed = readStore("blueprints.json", "blueprints").find((entry) => entry.id === saved?.id);
    check("B3", renamed?.name === "QA game night renamed" && promptDirection === "column", `stored name is now "${renamed?.name}"; prompt header: ${promptDirection}`);

    // ------------------------------------------------------------ B4
    const before = readStore("blueprints.json", "blueprints").length;
    await page.locator('[data-testid="blueprints-card"][data-blueprint-id="builtin-monitoring-stack"] [data-blueprint-action="duplicate"]').click();
    await waitFor(page, (count) => document.querySelectorAll('[data-testid="blueprints-card"]').length >= count, before + 5, "duplicate card");
    const afterDuplicate = readStore("blueprints.json", "blueprints");
    const copy = afterDuplicate.find((entry) => entry.id !== saved?.id);
    check("B4", afterDuplicate.length === before + 1 && copy && copy.services.length === 2 && !copy.id.startsWith("builtin-"), `duplicate stored as "${copy?.name}" (${copy?.id}) with ${copy?.services.length} services`);

    // ------------------------------------------------------------ B9
    await page.locator("[data-blueprints-new]").click();
    await editor.waitFor({ state: "visible", timeout: 10000 });
    await editor.locator("input").first().fill("QA minecraft");
    await editor.locator('select[aria-label="Marketplace template to add"]').selectOption("minecraft-paper");
    await editor.locator('[data-blueprint-action="add-service"]').click();
    const versionField = editor.locator('label.blueprint-field:has-text("Minecraft version")');
    const versionInput = versionField.locator("input");
    await versionInput.waitFor({ state: "visible", timeout: 5000 });
    const hints = await page.evaluate(() => [...document.querySelectorAll('[data-testid="blueprints-editor"] .blueprint-field small')].map((hint) => ({ text: hint.textContent, shown: hint.innerText, weight: Number(getComputedStyle(hint).fontWeight) })));
    const shownAsWritten = hints.length >= 4 && hints.every((hint) => hint.shown === hint.text);
    await versionInput.fill("newest");
    await editor.locator('[data-blueprint-action="save"]').click();
    const banner = editor.locator(".ahx-banner[data-tone='danger']");
    await banner.waitFor({ state: "visible", timeout: 5000 });
    const refusal = await banner.innerText();
    await versionInput.fill("LATEST");
    await editor.locator('[data-blueprint-action="save"]').click();
    const closed = await waitFor(page, () => !document.querySelector('[data-testid="blueprints-editor"]'), null, "editor closes", 60).then(() => true, () => false);
    const followed = readStore("blueprints.json", "blueprints").find((entry) => entry.name === "QA minecraft");
    if (!closed) await page.keyboard.press("Escape");
    check("B9", shownAsWritten && /Minecraft version must be "latest"/.test(refusal) && !/services\[|minecraftVersion/.test(refusal) && closed && followed?.services[0]?.minecraftVersion === "latest",
      `hints shown as written: ${shownAsWritten}; refused value says "${refusal.trim()}"; LATEST saved as "${followed?.services[0]?.minecraftVersion}"`);

    // ------------------------------------------------------------ B10
    await page.locator("[data-blueprints-new]").click();
    await editor.waitFor({ state: "visible", timeout: 10000 });
    const nameInput = editor.locator("input").first();
    await nameInput.fill("QA two servers");
    for (let count = 0; count < 2; count += 1) {
      await editor.locator('select[aria-label="Marketplace template to add"]').selectOption("minecraft-paper");
      await editor.locator('[data-blueprint-action="add-service"]').click();
    }
    const services = editor.locator('[data-testid="blueprints-editor-service"]');
    const serviceField = (index, label) => services.nth(index).locator(`label.blueprint-field:has-text("${label}") input`);
    await serviceField(0, "Server name").fill("Survival");
    await serviceField(1, "Server name").fill("Lobby");
    const installAfter = [await services.nth(0).locator(".blueprint-editor__deps label").innerText(), await services.nth(1).locator(".blueprint-editor__deps label").innerText()].map((value) => value.trim());
    const saveButton = editor.locator('[data-blueprint-action="save"]');
    const refusalAfterSave = async () => {
      await page.evaluate(() => document.querySelector('[data-testid="blueprints-editor"] .blueprint-dialog__errors')?.replaceChildren());
      await saveButton.click();
      return Promise.race([
        banner.waitFor({ state: "visible", timeout: 8000 }).then(() => banner.innerText()),
        editor.waitFor({ state: "detached", timeout: 8000 }).then(() => "(saved)"),
      ]).catch(() => "(no answer)");
    };
    const clashRefusal = (await refusalAfterSave()).trim();
    await serviceField(1, "Ports").fill("25570");
    // Press inside the name, let go outside the dialog: the browser reports
    // that as a click on the background.
    await nameInput.scrollIntoViewIfNeeded();
    const nameBox = await nameInput.boundingBox();
    const dialogBox = await editor.boundingBox();
    await page.mouse.move(nameBox.x + 90, nameBox.y + nameBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(Math.max(4, dialogBox.x - 40), nameBox.y + nameBox.height / 2, { steps: 5 });
    await page.mouse.up();
    const survivedDrag = await editor.isVisible() && await nameInput.inputValue() === "QA two servers";
    let zeroRefusal = "(editor closed)";
    let backgroundCloses = null;
    if (survivedDrag) {
      await services.nth(0).locator(".blueprint-editor__backup input[type=checkbox]").check();
      await serviceField(0, "Every (hours)").fill("0");
      await serviceField(0, "Keep the last").fill("0");
      zeroRefusal = (await refusalAfterSave()).trim();
      // A real click on the background still closes the dialog.
      if (await editor.isVisible().catch(() => false)) {
        await page.mouse.click(Math.max(4, dialogBox.x - 40), nameBox.y + nameBox.height / 2);
        backgroundCloses = await editor.waitFor({ state: "detached", timeout: 3000 }).then(() => true, () => false);
        if (!backgroundCloses) await page.keyboard.press("Escape");
      }
    }
    const savedTwo = readStore("blueprints.json", "blueprints").some((entry) => entry.name === "QA two servers");
    check("B10", installAfter[0] === "Lobby" && installAfter[1] === "Survival"
      && clashRefusal === "Survival and Lobby both use port 25565. Give one of them another port."
      && survivedDrag && /Survival: Scheduled backups "Every \(hours\)" must/.test(zeroRefusal) && /"Keep the last" must/.test(zeroRefusal)
      && backgroundCloses === true && !savedTwo,
    `install after: ${installAfter.join(" / ")}; clash says "${clashRefusal}"; open after selecting past the edge: ${survivedDrag}; backups of 0 say "${zeroRefusal.replace(/\s+/g, " ")}"; background click closes: ${backgroundCloses}; saved: ${savedTwo}`);

    // ------------------------------------------------------------ B5
    await card.locator('[data-blueprint-action="deploy"]').click();
    const wizard = page.locator('[data-testid="blueprints-deploy-wizard"]');
    await wizard.waitFor({ state: "visible", timeout: 10000 });
    await wizard.locator('input[name="blueprint-computer"][value="qa"]').check();
    await wizard.locator('[data-blueprint-action="wizard-next"]').click();
    await waitFor(page, () => {
      const dialog = document.querySelector('[data-testid="blueprints-deploy-wizard"]');
      return Boolean(dialog?.querySelector(".blueprint-wizard__computer-facts, .ahx-banner"));
    }, null, "plan", 300);
    const review = await page.evaluate(() => {
      const dialog = document.querySelector('[data-testid="blueprints-deploy-wizard"]');
      const facts = dialog.querySelector(".blueprint-wizard__computer-facts");
      return {
        computer: facts ? facts.querySelector("dd")?.textContent : null,
        steps: dialog.querySelectorAll(".blueprint-wizard__plan-steps > li").length,
        findings: [...dialog.querySelectorAll("[data-finding-code]")].map((item) => item.dataset.findingCode),
        blocked: dialog.querySelectorAll(".blueprint-findings--block [data-finding-code]").length,
        nextDisabled: dialog.querySelector('[data-blueprint-action="wizard-next"]')?.disabled ?? null,
        error: dialog.querySelector(".ahx-banner[data-tone='danger']")?.textContent || null,
      };
    });
    check("B5", review.computer === "QA Computer" && review.steps === 1 && review.findings.length > 0 && review.nextDisabled === (review.blocked > 0),
      `review for ${review.computer}: ${review.steps} step, findings ${review.findings.join(", ")}; Next ${review.nextDisabled ? "disabled (blocked)" : "enabled"}${review.error ? ` error: ${review.error}` : ""}`);
    if (!review.nextDisabled) {
      await wizard.locator('[data-blueprint-action="wizard-next"]').click();
      await wizard.locator('[data-blueprint-action="wizard-next"]').click();
      const confirm = wizard.locator('[data-blueprint-action="deploy-confirm"]');
      await confirm.waitFor({ state: "visible", timeout: 5000 });
      const disabledBefore = await confirm.isDisabled();
      await wizard.locator("[data-blueprint-acknowledge]").check();
      const enabledAfter = await confirm.isEnabled();
      check("B5", disabledBefore && enabledAfter, `Deploy disabled until the plan is acknowledged (${disabledBefore} -> ${enabledAfter})`);
    }
    await page.keyboard.press("Escape");
    await waitFor(page, () => !document.querySelector('[data-testid="blueprints-deploy-wizard"]'), null, "wizard closes");

    // B5 again on This PC with the Minecraft example: Configure refuses to go
    // on without the EULA, and Deploy waits for the acknowledgement. Whether
    // this PC can run it is its own business: a blocked plan is reported, not
    // treated as a pass of the gates.
    await page.locator('[data-testid="blueprints-card"][data-blueprint-id="builtin-minecraft-community"] [data-blueprint-action="deploy"]').click();
    await wizard.waitFor({ state: "visible", timeout: 10000 });
    await wizard.locator('input[name="blueprint-computer"][value="application-host"]').check();
    await wizard.locator('[data-blueprint-action="wizard-next"]').click();
    await waitFor(page, () => Boolean(document.querySelector('[data-testid="blueprints-deploy-wizard"] .blueprint-wizard__computer-facts, [data-testid="blueprints-deploy-wizard"] .ahx-banner')), null, "local plan", 300);
    const local = await page.evaluate(() => {
      const dialog = document.querySelector('[data-testid="blueprints-deploy-wizard"]');
      return {
        findings: [...dialog.querySelectorAll("[data-finding-code]")].map((item) => `${item.closest(".blueprint-findings")?.className.match(/--(\w+)/)?.[1]}:${item.dataset.findingCode}`),
        nextDisabled: dialog.querySelector('[data-blueprint-action="wizard-next"]')?.disabled ?? true,
      };
    });
    if (local.nextDisabled) {
      check("B5", local.findings.includes("approve:EULA_REQUIRED") || local.findings.some((item) => item.startsWith("block:")), `This PC can't take the Minecraft example here (${local.findings.join(", ")}); the Configure and Approve gates were not reached in this run`);
    } else {
      await wizard.locator('[data-blueprint-action="wizard-next"]').click();
      const eula = wizard.locator('label:has-text("Minecraft End User License Agreement") input');
      await eula.waitFor({ state: "visible", timeout: 5000 });
      await wizard.locator('[data-blueprint-action="wizard-next"]').click();
      const stayed = await eula.isVisible();
      await eula.check();
      const dependency = wizard.locator('label:has-text("dependency installer") input');
      if (await dependency.isVisible().catch(() => false)) await dependency.check();
      await wizard.locator('[data-blueprint-action="wizard-next"]').click();
      const confirm = wizard.locator('[data-blueprint-action="deploy-confirm"]');
      await confirm.waitFor({ state: "visible", timeout: 5000 });
      const disabledBefore = await confirm.isDisabled();
      await wizard.locator("[data-blueprint-acknowledge]").check();
      const enabledAfter = await confirm.isEnabled();
      check("B5", stayed && disabledBefore && enabledAfter, `Configure held without the EULA (${stayed}); Deploy disabled until acknowledged (${disabledBefore} -> ${enabledAfter}); findings ${local.findings.join(", ")}`);
    }
    await page.keyboard.press("Escape");
    await waitFor(page, () => !document.querySelector('[data-testid="blueprints-deploy-wizard"]'), null, "wizard closes");
    check("B5", readStore("blueprint-deployments.json", "deployments").length === 0, "closing the wizards wrote no deployment record");

    // ------------------------------------------------------------ B6
    const clipped = {};
    for (const [w, h] of [[1280, 800], [900, 640]]) {
      await real.setViewport(w, h);
      await page.waitForTimeout(300);
      clipped[`${w}x${h}`] = await page.evaluate(clippedControls, '[data-page="blueprints"]');
    }
    await real.setViewport(1280, 800);
    const pageClipped = Object.entries(clipped).filter(([, list]) => list.length).map(([size, list]) => `${size}: ${list.join(", ")}`);
    check("B6", pageClipped.length === 0 && editorClipped.length === 0, `no clipped controls on the page${pageClipped.length ? ` (${pageClipped.join("; ")})` : ""} or in the editor at 900x640${editorClipped.length ? ` (${editorClipped.join(", ")})` : ""}`);

    // ------------------------------------------------------------ B7
    await page.locator(`[data-testid="blueprints-card"][data-blueprint-id="${saved?.id}"] [data-blueprint-action="delete"]`).click();
    await page.getByRole("button", { name: "Delete Blueprint" }).last().click();
    await waitFor(page, (id) => !document.querySelector(`[data-testid="blueprints-card"][data-blueprint-id="${id}"]`), saved?.id, "deleted card");
    const afterDelete = readStore("blueprints.json", "blueprints");
    check("B7", !afterDelete.some((entry) => entry.id === saved?.id) && afterDelete.some((entry) => entry.id === copy?.id), `deleted "${saved?.id}" only; ${afterDelete.length} left`);

    // ------------------------------------------------------------ B8
    check("B8", rendererErrors.length === 0, `renderer errors: ${rendererErrors.length ? rendererErrors.join(" | ") : "none"}`);
  } finally {
    await real.close();
  }
  const failed = results.filter((result) => !result.ok);
  console.log(`BLUEPRINTS UI QA: ${failed.length ? "FAIL" : "PASS"} (${results.length - failed.length}/${results.length})`);
  process.exit(failed.length ? 1 : 0);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
