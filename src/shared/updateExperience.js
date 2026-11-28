// Build 218-C/E: one update experience in plain words.
//
// Turns the app updater's state (updates:getState / updates:status), the
// Agent update overview (nodes:agentUpdateOverview) and both update histories
// into answers a person without technical knowledge can act on:
// is there an update, what is updated, why, will servers stop, is data kept,
// how long, and what to do if it fails. Raw errors stay available as
// `technical` for the "Details" disclosure.
//
// App and Agent updates stay separate: this file only describes them.
// Every claim below comes from recorded behaviour (Build 217-E/H shutdown
// review, Build 217 RC acceptance), not from hopes. Side-effect free; Node
// smokes load the same file.
(function initializeUpdateExperience(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.AnxUpdateExperience = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createUpdateExperienceApi() {
  "use strict";

  const WEBSITE = "anxhost.anxlabs.net";

  function text(value) {
    return value === null || value === undefined ? "" : String(value).trim();
  }

  // "2.0", 218 -> "Build 218"; "2.0-build217" -> "Build 217".
  function formatBuild(version, build) {
    const number = Number(build);
    if (Number.isInteger(number) && number > 0) return `Build ${number}`;
    const match = text(version).match(/build\s*(\d+)/i);
    if (match) return `Build ${Number(match[1])}`;
    return text(version) || "a newer build";
  }

  // First readable line of the release notes, without Markdown, so "why
  // update" has a real answer. Never more than one sentence-sized line.
  function releaseHighlight(notes) {
    const lines = text(notes).split(/\r?\n/).map((line) => line.trim());
    for (const line of lines) {
      if (!line || /^#/.test(line) || /^```/.test(line) || /^\|/.test(line) || /^[-=*_]{3,}$/.test(line)) continue;
      const plain = line
        .replace(/^[-*+]\s+/, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`]/g, "")
        .trim();
      if (plain.length < 12) continue;
      return plain.length > 180 ? `${plain.slice(0, 179)}…` : plain;
    }
    return "";
  }

  function updateFacts(update, { platform } = {}) {
    const windows = !platform || platform === "win32";
    const highlight = releaseHighlight(update && update.releaseNotes);
    return [
      ["What is updated", "AnxHost Control Center on this PC. Agents on your other computers are updated separately, below."],
      ["Why update", highlight ? `${highlight} See the release notes for everything new.` : "Fixes and improvements. See the release notes for everything new."],
      ["Your servers", "Servers this app runs on this PC are stopped and saved before AnxHost closes. Servers run by an Agent, Docker containers and your other computers keep running."],
      ["Your data", "Kept. Settings, servers, backups and paired phones are stored outside the app and are not changed."],
      ["How long", "AnxHost closes while the installer runs, usually 1 to 2 minutes."],
      ["Permission", windows
        ? "Windows asks for administrator approval to update AnxHost's background Helper."
        : "Your system may ask for your password to install the package."],
      ["If it fails", `The current version keeps working. Try again, or download the installer from ${WEBSITE}.`],
    ];
  }

  // Plain-words reading of an updater error; the raw text goes to `technical`.
  function classifyError(state) {
    const raw = text(state && state.error);
    const signature = state && state.signature;
    if ((signature && signature.applicable && signature.verified === false) || /checksum|signature|size no longer matches|incomplete/i.test(raw)) {
      return {
        headline: "The update didn't pass its safety check",
        detail: "The downloaded file didn't match what AnxLabs published, so it was not installed. Nothing on this PC changed.",
        recovery: [
          "Download the update again.",
          `If it happens again, download the installer from ${WEBSITE} instead.`,
        ],
      };
    }
    if (/not publicly downloadable|HTTP (401|403|404)|release asset/i.test(raw)) {
      return {
        headline: "The update file can't be downloaded by the app",
        detail: "AnxHost found the update, but the file isn't available for the app to download. Nothing on this PC changed.",
        recovery: [`Download the installer from ${WEBSITE} and run it.`],
      };
    }
    if (/timed out|ENOTFOUND|ECONNRESET|ECONNREFUSED|EAI_AGAIN|network|socket|HTTP 5\d\d/i.test(raw)) {
      return {
        headline: "AnxHost couldn't reach the update service",
        detail: "Your internet connection or the update service may be down. Nothing on this PC changed.",
        recovery: ["Check that this PC is online.", "Try again in a few minutes."],
      };
    }
    if (/installer could not be opened/i.test(raw)) {
      return {
        headline: "The installer didn't open",
        detail: "AnxHost is still on its current version. Nothing was lost.",
        recovery: ["Try installing again.", `Or download the installer from ${WEBSITE} and run it.`],
      };
    }
    return {
      headline: "The update didn't finish",
      detail: "AnxHost is still on its current version. Nothing was lost.",
      recovery: ["Try again.", `If it keeps failing, download the installer from ${WEBSITE}.`],
    };
  }

  // state: the updater state; options.currentLabel / currentBuild describe
  // this install; options.platform is process.platform.
  function describeAppUpdate(state, options = {}) {
    const s = state || {};
    const update = s.latest || {};
    const current = formatBuild(options.currentVersion, options.currentBuild || update.currentBuild);
    const target = formatBuild(update.latestReleaseVersion || update.latestVersion, update.latestBuild);
    const channel = text(update.installedChannel || options.channel);
    const base = { status: s.status || "idle", tone: "info", headline: "", detail: "", facts: [], recovery: null, notice: null, progress: null, canCancel: false, primary: null, technical: text(s.error) };
    const pending = s.pendingInstall || null;

    if (s.storeError) {
      return { ...base, status: "store-error", tone: "warning", headline: "Saved update settings couldn't be read", detail: "Updates still work. The original file was kept so it can be recovered.", technical: text(s.storeError.message) || base.technical };
    }
    if (s.status === "downloading" || s.downloadInFlight) {
      const p = s.progress || {};
      const percent = Number.isFinite(p.percent) ? Math.max(0, Math.min(100, p.percent)) : null;
      return { ...base, status: "downloading", tone: "busy", headline: `Downloading ${target}`, detail: "You can keep using AnxHost. Nothing changes until you choose to install.", progress: { percent, receivedBytes: Number(p.receivedBytes) || 0, totalBytes: Number(p.totalBytes) || 0 }, canCancel: true };
    }
    if (s.status === "checking" || s.checkInFlight) {
      return { ...base, status: "checking", tone: "busy", headline: "Checking for updates…", detail: "" };
    }
    if (s.status === "downloaded") {
      return { ...base, status: "downloaded", tone: "info", headline: `${target} is ready to install`, detail: "The download was verified. Install when it suits you.", facts: updateFacts(update, options), primary: "install" };
    }
    if (pending && ["handoff-unconfirmed", "handoff-failed"].includes(pending.status)) {
      return {
        ...base,
        status: "install-unconfirmed",
        tone: "warning",
        headline: "The last update didn't finish",
        detail: `AnxHost is still on ${current}. Nothing was lost.`,
        recovery: ["Check for updates and install again.", `Or download the installer from ${WEBSITE} and run it.`],
        primary: "check",
        technical: text(pending.errorCode || pending.guidance) || base.technical,
      };
    }
    if (s.status === "cancelled") {
      return { ...base, status: "cancelled", tone: "info", headline: "Download cancelled", detail: "Nothing was changed. You can download the update again at any time.", primary: "download" };
    }
    if (s.status === "error") {
      const reading = classifyError(s);
      return { ...base, status: "error", tone: "critical", headline: reading.headline, detail: reading.detail, recovery: reading.recovery, primary: "retry" };
    }
    if (update.hasUpdate && (s.status === "available" || s.status === "skipped" || s.status === "idle" || !s.status)) {
      const skipped = Boolean(update.skipped);
      return { ...base, status: skipped ? "skipped" : "available", tone: "info", headline: skipped ? `You skipped ${target}` : `${target} is available`, detail: `You have ${current}.`, facts: updateFacts(update, options), primary: "download" };
    }
    if (s.status === "unavailable") {
      return { ...base, status: "unavailable", tone: "warning", headline: "AnxHost couldn't check for updates right now", detail: "Nothing is wrong with this PC.", recovery: ["Check that this PC is online.", `Try again later, or see ${WEBSITE} for the latest build.`], primary: "check" };
    }
    const other = update.otherChannelRelease || null;
    const notice = other
      ? `${formatBuild(null, update.latestBuild) || other.label} is available on the ${other.channel} channel. You're on ${channel || "your current channel"}, and AnxHost never switches channels for you. Download it from ${WEBSITE} if you want to switch.`
      : null;
    if (s.status === "up-to-date") {
      return { ...base, status: "up-to-date", tone: "ok", headline: "You're up to date", detail: channel ? `${current} is the latest ${channel} build.` : `${current} is the latest build.`, notice, primary: "check" };
    }
    return { ...base, status: "idle", tone: "info", headline: "Updates are checked when AnxHost starts", detail: `You have ${current}.`, notice, primary: "check" };
  }

  const AGENT_STATES = Object.freeze({
    "up-to-date": { tone: "ok", label: "Up to date" },
    "update-available": { tone: "info", label: "Update available" },
    offline: { tone: "muted", label: "Not connected" },
    unsupported: { tone: "muted", label: "Updated another way" },
    local: { tone: "ok", label: "Updates with this app" },
    "unknown-build": { tone: "warning", label: "Needs a one-time manual update" },
    "newer-than-desktop": { tone: "warning", label: "Newer than this app" },
    unknown: { tone: "warning", label: "Unknown" },
  });

  // One computer's Agent, from classifyNodeAgentUpdate. `blocker` is set when
  // an update exists but can't run from here, with the reason in words.
  function describeAgentRow(entry) {
    const e = entry || {};
    const known = AGENT_STATES[e.state] || AGENT_STATES.unknown;
    const needsSetup = e.state === "update-available" && !e.canUpdate;
    const knownBuild = text(e.installedBuild) ? formatBuild(e.installedBuild, null) : "";
    return {
      nodeId: e.nodeId || null,
      name: text(e.name) || "Computer",
      // This PC's Agent ships inside the app, so its build is the app's.
      build: knownBuild || (e.state === "local" ? "Same build as this app" : "Build not reported"),
      targetBuild: e.targetBuild ? formatBuild(e.targetBuild, null) : null,
      tone: needsSetup ? "warning" : known.tone,
      label: needsSetup ? "Update available, needs setup" : known.label,
      canUpdate: e.canUpdate === true,
      blocker: needsSetup || ["unknown-build", "newer-than-desktop", "unsupported"].includes(e.state) ? text(e.reason) : "",
      interruption: e.state === "update-available"
        ? "Updating restarts this Agent. A package install waits until its servers are stopped; Docker containers and separate services keep running."
        : "",
    };
  }

  function describeAgentSummary(overview) {
    const rows = (overview && Array.isArray(overview.nodes) ? overview.nodes : []).map(describeAgentRow);
    const remote = rows.filter((row) => row.label !== AGENT_STATES.local.label);
    if (!rows.length) return { headline: "No computers are connected yet.", rows };
    const upToDate = remote.filter((row) => row.label === AGENT_STATES["up-to-date"].label).length;
    const ready = remote.filter((row) => row.canUpdate).length;
    const needsHelp = remote.filter((row) => row.blocker).length;
    const parts = [];
    if (!remote.length) parts.push("Only this PC is connected. Its Agent updates with this app.");
    else parts.push(`${upToDate} of ${remote.length} other ${remote.length === 1 ? "computer is" : "computers are"} up to date.`);
    if (ready) parts.push(`${ready} can be updated from here, one at a time.`);
    if (needsHelp) parts.push(`${needsHelp} ${needsHelp === 1 ? "needs" : "need"} a step from you first.`);
    return { headline: parts.join(" "), rows };
  }

  const APP_EVENTS = Object.freeze({
    "download-verified": { tone: "ok", title: (to) => `Downloaded ${to} (verified)` },
    "download-failed": { tone: "critical", title: (to) => `Download of ${to} failed` },
    "download-cancelled": { tone: "muted", title: (to) => `Download of ${to} cancelled` },
    "install-postponed": { tone: "warning", title: (to) => `Install of ${to} waited for work on this PC` },
    "installer-opened": { tone: "info", title: (to) => `Installer opened for ${to}` },
    "install-failed": { tone: "critical", title: (to) => `Install of ${to} failed` },
    "update-confirmed": { tone: "ok", title: (to) => `Updated to ${to}` },
    "update-not-confirmed": { tone: "warning", title: (to) => `Update to ${to} didn't finish` },
  });
  const AGENT_STATUS = Object.freeze({
    running: { tone: "busy", word: "updating" },
    succeeded: { tone: "ok", word: "updated" },
    "up-to-date": { tone: "ok", word: "already up to date" },
    skipped: { tone: "muted", word: "skipped" },
    failed: { tone: "critical", word: "update failed" },
    "needs-approval": { tone: "warning", word: "needs your approval" },
    available: { tone: "info", word: "update available" },
  });

  function describeHistoryEntry(entry) {
    const e = entry || {};
    if (e.kind === "app" && APP_EVENTS[e.event]) {
      const known = APP_EVENTS[e.event];
      return { at: text(e.at), kind: "app", tone: known.tone, title: known.title(formatBuild(e.toVersion, e.toBuild)), detail: "AnxHost on this PC" };
    }
    const status = AGENT_STATUS[e.status] || { tone: "info", word: text(e.status) || "update" };
    const builds = e.fromBuild || e.toBuild ? `${e.fromBuild ? formatBuild(e.fromBuild, null) : "?"} → ${formatBuild(e.verifiedBuild || e.toBuild, null)}` : "";
    const rollback = e.rollback === "rolled-back" ? " The old Agent was restored and is healthy." : e.rollback === "rollback-failed" ? " Restoring the old Agent also failed." : "";
    return { at: text(e.at), kind: "agent", tone: status.tone, title: `${text(e.name) || "Computer"}: Agent ${status.word}`, detail: `${builds}${rollback}`.trim() };
  }

  // Newest first, both kinds together, at most `limit` entries.
  function mergeHistory(appEntries, agentEntries, limit = 20) {
    const app = (Array.isArray(appEntries) ? appEntries : []).map((entry) => ({ ...entry, kind: "app" }));
    const agent = (Array.isArray(agentEntries) ? agentEntries : []).map((entry) => ({ ...entry, kind: "agent" }));
    return [...app, ...agent]
      .filter((entry) => entry && entry.at)
      .sort((left, right) => String(right.at).localeCompare(String(left.at)))
      .slice(0, limit)
      .map(describeHistoryEntry);
  }

  return Object.freeze({
    AGENT_STATES,
    WEBSITE,
    classifyError,
    describeAgentRow,
    describeAgentSummary,
    describeAppUpdate,
    describeHistoryEntry,
    formatBuild,
    mergeHistory,
    releaseHighlight,
    updateFacts,
  });
});
