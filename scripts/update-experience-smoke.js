#!/usr/bin/env node
// Build 218-A/C/E: the plain-words update model and the ISTU impact rows.
//   E1-E9  describeAppUpdate answers the ISTU questions for every state
//   A1-A4  each computer's Agent: status, blocker, interruption
//   H1-H3  merged history in words, newest first
//   I1-I4  the shared "what happens" rows of a confirmation
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ux = require("../src/shared/updateExperience");
const impact = require("../src/shared/istuImpact");

const results = [];
function check(id, name, fn) {
  try {
    fn();
    results.push(true);
    console.log(`PASS ${id} ${name}`);
  } catch (error) {
    results.push(false);
    console.error(`FAIL ${id} ${name}: ${error.message}`);
  }
}

const labels = (view) => view.facts.map(([label]) => label);
const ISTU_QUESTIONS = ["What is updated", "Why update", "Your servers", "Your data", "How long", "Permission", "If it fails"];
const available = {
  status: "available",
  latest: { hasUpdate: true, latestReleaseVersion: "2.0", latestBuild: 218, currentBuild: 217, installedChannel: "Private Alpha", releaseNotes: "# Build 218\n\n- Updates are now in one place, in plain words.\n- More" },
};

check("E1", "an available update answers every ISTU question", () => {
  const view = ux.describeAppUpdate(available, { platform: "win32" });
  assert.strictEqual(view.headline, "Build 218 is available");
  assert.strictEqual(view.detail, "You have Build 217.");
  assert.deepStrictEqual(labels(view), ISTU_QUESTIONS);
  assert.match(view.facts[1][1], /^Updates are now in one place, in plain words\./, "why = the first release-note line");
  assert.match(view.facts[2][1], /Servers run by an Agent, Docker containers and your other computers keep running/);
  assert.match(view.facts[5][1], /administrator approval/);
  assert.strictEqual(view.primary, "download");
});
check("E2", "downloading shows real progress and can be cancelled", () => {
  const view = ux.describeAppUpdate({ status: "downloading", downloadInFlight: true, progress: { percent: 42, receivedBytes: 100, totalBytes: 240 }, latest: available.latest });
  assert.strictEqual(view.canCancel, true);
  assert.strictEqual(view.progress.percent, 42);
  assert.strictEqual(view.tone, "busy");
});
check("E3", "an unknown size is not turned into a fake percentage", () => {
  const view = ux.describeAppUpdate({ status: "downloading", progress: { percent: null, receivedBytes: 100, totalBytes: 0 }, latest: available.latest });
  assert.strictEqual(view.progress.percent, null);
});
check("E4", "a cancel is not a failure", () => {
  const view = ux.describeAppUpdate({ status: "cancelled", latest: available.latest });
  assert.strictEqual(view.tone, "info");
  assert.match(view.detail, /Nothing was changed/);
  assert.strictEqual(view.recovery, null);
});
check("E5", "a corrupted download says what happened and what to do, with the raw error kept for Details", () => {
  const view = ux.describeAppUpdate({ status: "error", error: "Update checksum verification failed.", latest: available.latest });
  assert.strictEqual(view.headline, "The update didn't pass its safety check");
  assert.match(view.detail, /Nothing on this PC changed/);
  assert(view.recovery.length >= 2);
  assert.strictEqual(view.technical, "Update checksum verification failed.");
});
check("E6", "a refused signature reads as a safety check, a network error as a connection problem", () => {
  assert.match(ux.describeAppUpdate({ status: "error", error: "x", signature: { applicable: true, verified: false } }).headline, /safety check/);
  assert.match(ux.describeAppUpdate({ status: "error", error: "Update metadata request timed out." }).headline, /couldn't reach/);
});
check("E7", "an install that never arrived is shown, with recovery", () => {
  const view = ux.describeAppUpdate({ status: "up-to-date", pendingInstall: { status: "handoff-unconfirmed", errorCode: null }, latest: { currentBuild: 217 } });
  assert.strictEqual(view.status, "install-unconfirmed");
  assert.match(view.detail, /still on Build 217\. Nothing was lost/);
  assert(view.recovery.length);
});
check("E8", "up to date names the channel; another channel's build is a notice, never an offer", () => {
  const view = ux.describeAppUpdate({ status: "up-to-date", latest: { hasUpdate: false, currentBuild: 217, latestBuild: 230, installedChannel: "Private Alpha", otherChannelRelease: { channel: "Beta", label: "Version 2.1 Build 230 Beta" } } });
  assert.strictEqual(view.headline, "You're up to date");
  assert.match(view.detail, /latest Private Alpha build/);
  assert.match(view.notice, /Build 230 is available on the Beta channel.*never switches channels for you/);
  assert.notStrictEqual(view.primary, "download");
});
check("E9", "a ready update offers install with the same facts", () => {
  const view = ux.describeAppUpdate({ status: "downloaded", latest: available.latest }, { platform: "linux" });
  assert.strictEqual(view.primary, "install");
  assert.match(view.facts[5][1], /password/);
});

check("A1", "an updatable computer says what restarts and what keeps running", () => {
  const row = ux.describeAgentRow({ nodeId: "n1", name: "Anxlab", state: "update-available", canUpdate: true, installedBuild: "2.0-build214", targetBuild: "2.0-build218", reason: "Update 2.0-build214 → 2.0-build218." });
  assert.strictEqual(row.label, "Update available");
  assert.strictEqual(row.build, "Build 214");
  assert.strictEqual(row.targetBuild, "Build 218");
  assert.strictEqual(row.blocker, "");
  assert.match(row.interruption, /restarts this Agent.*Docker containers and separate services keep running/);
});
check("A2", "a computer that can't be updated from here explains why", () => {
  const row = ux.describeAgentRow({ name: "Anxlab", state: "update-available", canUpdate: false, installedBuild: "2.0-build214", reason: "The computer's SSH profile signs in with a password. Set up key sign-in for it on the SSH page to update it from here." });
  assert.strictEqual(row.label, "Update available, needs setup");
  assert.match(row.blocker, /password/);
  assert.strictEqual(row.tone, "warning");
});
check("A3", "offline and local computers are described, not hidden", () => {
  assert.strictEqual(ux.describeAgentRow({ state: "offline", name: "VPS" }).label, "Not connected");
  assert.strictEqual(ux.describeAgentRow({ state: "local", name: "This PC" }).label, "Updates with this app");
  assert.strictEqual(ux.describeAgentRow({ state: "local", name: "This PC" }).build, "Same build as this app");
  assert.strictEqual(ux.describeAgentRow({ state: "offline", name: "VPS" }).build, "Build not reported");
});
check("A4", "the summary counts other computers, one at a time", () => {
  const summary = ux.describeAgentSummary({ nodes: [
    { state: "local", name: "This PC" },
    { state: "up-to-date", name: "Node 00", installedBuild: "2.0-build218" },
    { state: "update-available", canUpdate: true, name: "Node 01", installedBuild: "2.0-build217" },
  ] });
  assert.strictEqual(summary.headline, "1 of 2 other computers are up to date. 1 can be updated from here, one at a time.");
  assert.strictEqual(summary.rows.length, 3);
});

check("H1", "app and Agent history merge newest first", () => {
  const merged = ux.mergeHistory(
    [{ kind: "app", event: "update-confirmed", toVersion: "2.0", toBuild: 218, at: "2026-11-28T10:00:00Z" }],
    [{ name: "Anxlab", status: "succeeded", fromBuild: "2.0-build214", toBuild: "2.0-build218", at: "2026-11-28T11:00:00Z" }],
  );
  assert.strictEqual(merged[0].title, "Anxlab: Agent updated");
  assert.strictEqual(merged[0].detail, "Build 214 → Build 218");
  assert.strictEqual(merged[1].title, "Updated to Build 218");
});
check("H2", "a rolled-back Agent update says the old Agent is healthy", () => {
  const entry = ux.describeHistoryEntry({ name: "VPS", status: "failed", fromBuild: "2.0-build217", toBuild: "2.0-build218", rollback: "rolled-back", at: "x" });
  assert.match(entry.detail, /restored and is healthy/);
  assert.strictEqual(entry.tone, "critical");
});
check("H3", "history is limited", () => {
  const many = Array.from({ length: 40 }, (_, index) => ({ kind: "app", event: "download-verified", toBuild: index, at: `2026-11-28T10:${String(index).padStart(2, "0")}:00Z` }));
  assert.strictEqual(ux.mergeHistory(many, [], 12).length, 12);
});

check("I1", "impact rows come out in one fixed order with fixed labels", () => {
  const rows = impact.buildImpactRows({ ifFails: "Nothing changes.", computer: "Anxlab", what: "Restarts the Agent.", servers: "Servers under this Agent stop." });
  assert.deepStrictEqual(rows.map(([label]) => label), ["What happens", "Computer", "Servers", "If it fails"]);
});
check("I2", "empty and missing values are left out, not guessed", () => {
  assert.deepStrictEqual(impact.buildImpactRows({ what: "  ", computer: null }), []);
  assert.deepStrictEqual(impact.buildImpactRows(null), []);
});
check("I3", "long values are bounded", () => {
  const [[, value]] = impact.buildImpactRows({ what: "x".repeat(1000) });
  assert(value.length <= 400);
});
check("I4", "the renderer feeds impact rows into the existing confirmation; nothing bypasses it", () => {
  const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  assert.match(app, /function createSecurityConfirmation\(\{[^)]*impact = null/);
  assert.match(app, /details = buildConfirmationDetailRows\(impact, details\);/);
  // confirmDestructiveAction still asks unless the user turned confirmations off,
  // and a typed phrase or Guided Mode still forces it (unchanged rule).
  assert.match(app, /if \(settings\["general\.confirmDestructiveActions"\] === false && !isGuidedModeEnabled\(settings\) && !phrase\) \{\s*return true;/);
  const index = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert(index.indexOf("src/shared/istuImpact.js") < index.indexOf('src="app.js"'), "the model loads before app.js");
  assert(index.indexOf("src/shared/updateExperience.js") < index.indexOf('src="app.js"'));
});

const failed = results.filter((ok) => !ok).length;
console.log(`${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
