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
//   B11 the same template added twice gets two names, two servers with one
//      name are refused on Save, and adding a service keeps what was typed (a
//      backup value of 0, port text that isn't a number)
//   B12 the library names the servers a service waits for, not their keys
//   B13 a whole deployment in the app, with only the calls that install, save
//      a schedule or delete replaced in the main process: approvals are asked
//      again after another computer is checked, a partial result names the
//      server that failed, the open "What happened" list stays open, a retry's
//      review says what is already installed and saves the missing schedule,
//      and clean-up keeps a running container
//   B14 "Open in My Servers" opens the server on the computer it was deployed
//      to, not a server of that name on the selected computer
//
// Nothing is installed: in B5 the wizard is never confirmed, and in B13 the
// installer is a stand-in.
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

    // ------------------------------------------------------------ B11
    await page.locator("[data-blueprints-new]").click();
    await editor.waitFor({ state: "visible", timeout: 10000 });
    await editor.locator("input").first().fill("QA twins");
    const addService = async (templateId) => {
      await editor.locator('select[aria-label="Marketplace template to add"]').selectOption(templateId);
      await editor.locator('[data-blueprint-action="add-service"]').click();
    };
    await addService("minecraft-paper");
    await services.nth(0).locator(".blueprint-editor__backup input[type=checkbox]").check();
    await serviceField(0, "Every (hours)").fill("0");
    await serviceField(0, "Ports").fill("abc");
    await addService("minecraft-paper");
    const kept = { hours: await serviceField(0, "Every (hours)").inputValue(), ports: await serviceField(0, "Ports").inputValue() };
    const twinNames = [await serviceField(0, "Server name").inputValue(), await serviceField(1, "Server name").inputValue()];
    await serviceField(0, "Every (hours)").fill("6");
    await serviceField(0, "Ports").fill("25565");
    await serviceField(1, "Ports").fill("25570");
    await serviceField(0, "Server name").fill("Survival");
    await serviceField(1, "Server name").fill("survival");
    const twinRefusal = (await refusalAfterSave()).trim();
    if (await editor.isVisible().catch(() => false)) await page.keyboard.press("Escape");
    check("B11", kept.hours === "0" && kept.ports === "abc" && twinNames[0] && twinNames[1] === `${twinNames[0]} 2` && twinRefusal === "Two servers are named Survival. Give each its own name."
      && !readStore("blueprints.json", "blueprints").some((entry) => entry.name === "QA twins"),
    `default names: ${twinNames.join(" / ")}; after adding a service the first keeps hours "${kept.hours}" and ports "${kept.ports}"; same name says "${twinRefusal}"`);

    // ------------------------------------------------------------ B12
    const exampleText = await page.locator('[data-testid="blueprints-card"][data-blueprint-id="builtin-monitoring-stack"] .blueprint-card__services').innerText();
    const exampleServices = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config", "blueprints-builtin.json"), "utf8")).find((entry) => entry.id === "builtin-monitoring-stack").services;
    const waiting = exampleServices.find((entry) => entry.dependsOn?.length);
    const waitsFor = exampleServices.find((entry) => entry.key === waiting.dependsOn[0]);
    check("B12", waitsFor.name !== waitsFor.key && exampleText.includes(`after ${waitsFor.name}`) && !exampleText.includes(`after ${waitsFor.key}`), `"${exampleText.replace(/\s+/g, " ").trim()}"`);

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

    // ------------------------------------------------------------ B13
    await page.locator("[data-blueprints-new]").click();
    await editor.waitFor({ state: "visible", timeout: 10000 });
    await editor.locator("input").first().fill("QA stack");
    await addService("minecraft-paper");
    await serviceField(0, "Server name").fill("Game One");
    await services.nth(0).locator(".blueprint-editor__backup input[type=checkbox]").check();
    await addService("prometheus");
    await serviceField(1, "Server name").fill("Metrics One");
    await addService("grafana");
    await serviceField(2, "Server name").fill("Charts One");
    await services.nth(2).locator('.blueprint-editor__deps label:has-text("Metrics One") input').check();
    await editor.locator('[data-blueprint-action="save"]').click();
    await editor.waitFor({ state: "detached", timeout: 10000 });
    const stack = readStore("blueprints.json", "blueprints").find((entry) => entry.name === "QA stack");
    // Only what would touch a computer is replaced. The plan, the approvals,
    // the run and the records are the app's own.
    const servicePath = path.resolve(__dirname, "..", "src", "services", "blueprintService.js");
    await evaluateMain(app, (_electron, target) => {
      const blueprintService = process.mainModule.require(target);
      const fake = global.__blueprintQa = { instances: [], containers: [], installs: [], schedules: [], deleted: [], failInstall: "prometheus", failSchedule: true };
      blueprintService.configureBlueprintService({ overrides: {
        getExecutionTarget: (nodeId) => ({ type: "agent", nodeId, config: { nodeId } }),
        getAgentHealth: async () => ({ mode: "read-write", identity: { platform: "linux", architecture: "x64", agentArtifactVersion: "2.0-build219" } }),
        getAgentSystem: async () => ({ cpu: { cores: 8 }, memory: { total: 32 * 1024 ** 3, available: 24 * 1024 ** 3 }, disk: { free: 200 * 1024 ** 3 } }),
        listInstances: async () => ({ instances: fake.instances }),
        getDockerSnapshot: async () => ({ capabilities: { running: true }, containers: fake.containers }),
        getInstallPlanPreview: async ({ templateId }) => ({ dependencies: { checked: true, ok: templateId !== "minecraft-paper", missing: templateId === "minecraft-paper" ? [{ name: "Java 21" }] : [] } }),
        installTemplate: async (payload) => {
          fake.installs.push(payload.templateId);
          if (payload.templateId === fake.failInstall) throw Object.assign(new Error("Download failed"), { code: "DOWNLOAD_FAILED" });
          if (payload.templateId === "minecraft-paper") {
            fake.instances.push({ id: payload.options.id, templateId: payload.templateId });
            return { instance: { id: payload.options.id } };
          }
          fake.containers.push({ name: payload.options.id, state: "running", ports: [] });
          return { container: { name: payload.options.id } };
        },
        saveBackupSchedule: async (payload) => {
          if (fake.failSchedule) throw Object.assign(new Error("The Agent is busy"), { code: "AGENT_BUSY" });
          fake.schedules.push(payload.instanceId);
        },
        deleteInstance: async (id) => { fake.deleted.push(id); fake.instances = fake.instances.filter((entry) => entry.id !== id); },
        deleteDockerContainer: async (name) => { fake.deleted.push(name); },
      } });
    }, servicePath);
    const fakeState = () => evaluateMain(app, () => JSON.parse(JSON.stringify(global.__blueprintQa)));
    const nextStep = () => wizard.locator('[data-blueprint-action="wizard-next"]').click();
    const backStep = () => wizard.getByRole("button", { name: "Back", exact: true }).click();
    const planShown = () => waitFor(page, () => Boolean(document.querySelector('[data-testid="blueprints-deploy-wizard"] .blueprint-wizard__plan-steps')), null, "plan", 200);
    const confirm = wizard.locator('[data-blueprint-action="deploy-confirm"]');
    const acknowledge = wizard.locator("[data-blueprint-acknowledge]");
    const dependencyBox = wizard.locator('label:has-text("dependency installer") input');
    const eulaBox = wizard.locator('label:has-text("Minecraft End User License Agreement") input');
    await page.locator(`[data-testid="blueprints-card"][data-blueprint-id="${stack.id}"] [data-blueprint-action="deploy"]`).click();
    await wizard.waitFor({ state: "visible", timeout: 10000 });
    await wizard.locator('input[name="blueprint-computer"][value="application-host"]').check();
    await nextStep();
    await planShown();
    await nextStep();
    // The EULA box is ticked for the stand-in installer only; nothing is downloaded.
    await eulaBox.check();
    await dependencyBox.check();
    await nextStep();
    await acknowledge.check();
    await backStep();
    await backStep();
    await backStep();
    await wizard.locator('input[name="blueprint-computer"][value="qa"]').check();
    await nextStep();
    await planShown();
    await nextStep();
    const dependencyAskedAgain = !(await dependencyBox.isChecked());
    await dependencyBox.check();
    await nextStep();
    const acknowledgeAskedAgain = !(await acknowledge.isChecked()) && await confirm.isDisabled();
    await acknowledge.check();
    await confirm.click();
    const deploymentCard = page.locator('[data-testid="blueprints-deployment"]').filter({ hasText: "QA stack" });
    const waitForState = (label) => waitFor(page, (expected) => [...document.querySelectorAll('[data-testid="blueprints-deployment"]')].some((entry) => entry.textContent.includes("QA stack") && entry.querySelector(".blueprint-card__header .ahx-status")?.textContent === expected), label, `deployment ${label}`);
    await waitForState("Finished with problems");
    const partialText = await deploymentCard.innerText();
    await deploymentCard.locator("summary").click();
    await page.waitForTimeout(100);
    // A new record makes the page draw again.
    await evaluateMain(app, (_electron, target) => {
      const file = process.mainModule.require(target)._test.paths().deployments;
      const nodeFs = process.mainModule.require("fs");
      const store = JSON.parse(nodeFs.readFileSync(file, "utf8"));
      store.deployments[0].log.push({ at: new Date().toISOString(), message: "QA marker" });
      nodeFs.writeFileSync(file, JSON.stringify(store));
    }, servicePath);
    await page.evaluate(() => window.AnxBlueprintsPage.refresh());
    const logStaysOpen = await deploymentCard.locator("details").evaluate((node) => node.open && node.textContent.includes("QA marker"));
    await evaluateMain(app, () => { global.__blueprintQa.failInstall = null; global.__blueprintQa.failSchedule = false; });
    await deploymentCard.locator('[data-blueprint-action="retry"]').click();
    await wizard.waitFor({ state: "visible", timeout: 10000 });
    await planShown();
    const retrySteps = await wizard.locator(".blueprint-wizard__plan-steps > li").allInnerTexts();
    await nextStep();
    const retryAsksForLicence = await eulaBox.isVisible().catch(() => false);
    await nextStep();
    const retryWhat = await wizard.locator(".blueprint-wizard__impact dd").first().innerText();
    await acknowledge.check();
    await confirm.click();
    await waitForState("Deployed");
    const afterRetry = await fakeState();
    await deploymentCard.locator('[data-blueprint-action="remove-deployment"]').click();
    const removeDialog = page.locator(".app-modal").filter({ hasText: "Remove this deployment record?" });
    await removeDialog.locator("input[type=checkbox]").check();
    await removeDialog.getByRole("button", { name: "Remove", exact: true }).click();
    const sure = page.locator(".app-modal").filter({ hasText: "Delete the servers this deployment created?" });
    await sure.waitFor({ state: "visible", timeout: 5000 });
    await sure.locator("input").last().fill("DELETE");
    await sure.getByRole("button", { name: "Delete servers" }).click();
    await waitFor(page, () => /It's running\. Stop it first/.test(document.body.innerText), null, "reason shown", 60).catch(() => {});
    const afterRemove = await fakeState();
    const removedText = await deploymentCard.locator(".blueprint-deployment__service").first().innerText();
    const stackRecords = readStore("blueprint-deployments.json", "deployments").filter((entry) => entry.blueprintName === "QA stack");
    check("B13", dependencyAskedAgain && acknowledgeAskedAgain, `after another computer was checked: programs asked again ${dependencyAskedAgain}, plan asked again ${acknowledgeAskedAgain}`);
    check("B13", /Skipped because Metrics One didn't install/.test(partialText) && /Backup schedule not saved: The Agent is busy/.test(partialText) && !/prometheus didn't|because prometheus/.test(partialText) && logStaysOpen,
      `partial result names the server that failed; "What happened" stays open: ${logStaysOpen}`);
    check("B13", /isn't installed again/.test(retrySteps[0]) && /Back it up every/.test(retrySteps[0]) && !/Install /.test(retrySteps[0]) && !retryAsksForLicence && /^2 services installed in this order: Metrics One → Charts One\.$/.test(retryWhat)
      && afterRetry.installs.filter((id) => id === "minecraft-paper").length === 1 && JSON.stringify(afterRetry.schedules) === '["game-one"]',
    `retry review: "${(retrySteps[0] || "").replace(/\s+/g, " ")}"; asks for the licence again: ${retryAsksForLicence}; "${retryWhat}"; schedules saved: ${afterRetry.schedules.join(", ")}`);
    check("B13", JSON.stringify(afterRemove.deleted) === '["game-one"]' && stackRecords.length === 1 && /Removed/.test(removedText) && !/Backups every/.test(removedText), `clean-up deleted ${afterRemove.deleted.join(", ") || "nothing"}, kept the running containers and the record (${stackRecords.length})`);

    // ------------------------------------------------------------ B14
    await evaluateMain(app, (_electron, target) => process.mainModule.require(target).configureBlueprintService(), servicePath);
    const qaServers = await page.evaluate(async () => { const result = await window.anxos.instances.list({ nodeId: "qa" }); return (Array.isArray(result) ? result : result.instances).map((entry) => entry.id); });
    const deploymentsFile = path.join(configDir, "blueprint-deployments.json");
    const store = JSON.parse(fs.readFileSync(deploymentsFile, "utf8"));
    store.deployments.push({ ...store.deployments[0], id: "dep-open", blueprintName: "QA open", nodeId: "qa", state: "succeeded", createdAt: "2030-01-01T00:00:00.000Z", services: [{ key: "x", name: "Deployed there", templateId: "fivem", templateName: "FiveM", runtime: "native", instanceId: qaServers[0], ports: [], state: "done" }] });
    fs.writeFileSync(deploymentsFile, JSON.stringify(store));
    await page.evaluate(() => selectNode("application-host"));
    await page.evaluate(() => { showPage("blueprints"); return window.AnxBlueprintsPage.refresh(); });
    await page.locator('[data-blueprints-tab="deployments"]').click();
    const selectedBefore = await page.evaluate(() => getSelectedNodeId());
    await page.locator('[data-deployment-id="dep-open"] [data-blueprint-action="open-service"]').click();
    const opened = await waitFor(page, (id) => getSelectedNodeId() === "qa" && window.getActivePageName?.() === "instances" && selectedInstanceId === id, qaServers[0], "server on its own computer", 60).then(() => true, () => false);
    const openState = await page.evaluate(() => ({ node: getSelectedNodeId(), page: window.getActivePageName?.(), server: selectedInstanceId }));
    check("B14", selectedBefore === "application-host" && opened, `from ${selectedBefore}: ${openState.page}, ${openState.server} on ${openState.node}`);
    await page.evaluate(() => showPage("blueprints"));
    await page.locator('[data-blueprints-tab="library"]').click();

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
