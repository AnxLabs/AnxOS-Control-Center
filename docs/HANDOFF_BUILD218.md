# Build 218 handoff — Operation Unity

Plan: `PLANS.md` (Build 218 section). Protocol: `AGENTS.md` (ADP).
Contracts: `docs/anxhost/SHARED_SERVICES_CONTRACT.md`.

## Status

| Phase | State |
| --- | --- |
| 218-0 Context and plan | **Complete.** Baseline verified, branch created, plan written. |
| 218-B/D Contracts | **Complete** (documentation; no other repository changed). |
| 218-F Update safety | **Complete; local checkpoint commit.** |
| 218-C/E Unified update experience | **Complete; local checkpoint commit.** |
| 218-A ISTU across workflows | **Complete; local checkpoint commit.** |
| 218-G Build 217 leftovers | **Local items complete; owner items reported.** |
| 218-H Node 01 readiness | **Complete (fixtures only); local checkpoint commit.** |
| 218-I Stabilization and RC preparation | **Complete locally; stopped at the signed RC approval gate.** rc:validate 443/448 (3 fixed, 2 environmental with evidence); release tier 158/158. |

## Repository

- Branch `claude/anxhost-build-218`, created from `origin/dev` at `d1f93acd`
  ("docs(anxhost): Build 217 published"). The worktree started on
  `claude/anxhost-build218-istu-saus-efdc90`, which points at an old Build 210
  commit (`8745dcce`); it was left untouched.
- `node_modules` comes from `npm ci` in this worktree (no junction), so the
  package closure checks can run here.
- Nothing is pushed without approval.

## Time

| Phase | Start | Finish | Elapsed |
| --- | --- | --- | --- |
| 218-0, contracts, plan | 2026-11-27T20:4x-07:00 (session start) | 2026-11-27T21:04:19-07:00 (plan written) | about 0 h 20 min |

## 218-0 Context recovered (verified, not trusted)

| Reference in the brief | Checked | Result |
| --- | --- | --- |
| Published `v2.0-build217`, RC1 `9e1b3455` | `docs/HANDOFF_BUILD217.md`, `origin/dev` log | Matches |
| Last dev commit `d1f93acd` | `git log origin/dev` after `git fetch` | Matches (head of `origin/dev`) |
| 444/444 smokes, 10/10 artifacts, 15/15 live checks | Build 217 handoff | Recorded there; reused as evidence for unchanged components, not rerun |
| Website `https://anxhost.anxlabs.net` | Build 217 handoff (canonical since 2026-11-27) | Not re-probed in 218-0 |

Also read: `AGENTS.md`, `PLANS.md` (217 and 216), `docs/MASTER_ROADMAP.md`
(size only), `docs/anxhost/DOMAIN_MIGRATION_PLAN.md` (via the 217 handoff),
`docs/KNOWN_LIMITATIONS.md`, `docs/ASRE_INTEGRATION_STATUS.md`,
`docs/PHASE9_AUDIT.md`, the AnxGraph onboarding packet (stale, 25 days) and its
SAUS claims.

## 218-B/D Contracts

See `docs/anxhost/SHARED_SERVICES_CONTRACT.md`. Summary:

- ISTU is a philosophy with evidence in Sona; its React components are not
  reusable in AnxHost.
- SAUS is an unmerged Rust library; production use needs keys, a channel
  change and a merged home, each owner-approved.
- Codex Campaign 026 already built AnxHost's disabled SAUS test adapter
  (`anxlab-work/agent/codex-c08cdb`, 🔴 blocked on owner gates). It is kept,
  not rebuilt, not merged.
- ALSP would refuse a truthful AnxHost descriptor today; none is filed.

## 218-F Update safety (main process)

| Finding | Evidence | Change |
| --- | --- | --- |
| The updater never compared a release's declared channel with the installed one. Metadata marked Beta or Development would have been offered to a Private Alpha install as a normal update. | `resolveUpdateResult` compared version and build only | A release with a channel is offered only on the installed channel (names from the shared `releaseConfig` contract). A newer build on another channel is reported (`otherChannelRelease`) and logged `UPDATE_CHANNEL_MISMATCH`; switching stays the user's choice. Metadata without a channel behaves as before, so Build 216 and 217 paths are unchanged. All published metadata today says Private Alpha. |
| A download could not be cancelled by the user; an abort (only at shutdown) ended as status "error". | `activeDownload` existed, no IPC; the catch set `error` | `cancelDownload()` and `updates:cancel-download` (settings:write). The partial file is removed and the state reads "cancelled" with no error. |
| No record of the app's own update attempts beyond one `pendingInstall`. | `updates.json` holds skipped versions and one install record | `app-update-history.json` (separate from `updates.json`, so it can never block an update): verified, failed and cancelled downloads, install postponed while busy, installer opened, install failed, update confirmed or not confirmed after restart. Versions, builds, event and code only; at most 100 entries; `updates:history` (system:read). |
| Found by the new test: a version field passed any string, so a URL could have reached history. | H1 failed on the first run | History keeps only a plain dotted version. |

Validation (2026-11-27):

| Check | Result |
| --- | --- |
| `node --check` updateManager, updatesIpc, preload | PASS |
| `update-channel-history-smoke` (new, 15 checks: C1-C6, P1-P2, X1-X3, H1-H4) | PASS 15/15. Run against the 217 `updateManager.js` (temporary copy, removed): 3/15. C2 fails on behaviour (the Beta release is offered); C1/C6 fail on the missing `otherChannelRelease` field; C4-C5, X1-X3 and H1-H4 fail because the features do not exist. C3, P1 and P2 pass on both: existing behaviour kept. |
| `update-download-safety`, `update-handoff` (10), `updates-ipc-authorization`, `update-rollback-signalling`, `permission-matrix` (80 families, 422 channels) | PASS |
| Capability inventory regenerated deliberately: 1,575 rows (2 new IPC rows), 0 unmapped | PASS |

## 218-C/E One update experience

| Before | After |
| --- | --- |
| Settings › Updates was a developer grid ("Production updater status and Developer Git update status are kept separate") with version fields and a status line. Agent updates lived only in Agent Control; server updates elsewhere. | Settings › Updates opens on one plain status ("Build 218 is available", "You're up to date", "Download cancelled", "The update didn't pass its safety check") with the ISTU answers: what is updated, why (the first release-note line), whether servers stop, whether data is kept, how long, what permission, what happens if it fails. Real progress (aria-valuenow, MB of total) with Cancel. Recovery steps for every failure. Each computer's Agent with its build, whether it can be updated from here and, if not, why in words. One history for app and Agent updates. The technical grid (including the Phase 9 verification row) is folded under "Technical details" with the raw error. |
| The update dialog showed versions and release notes. | It also shows the same servers, data, time, permission and failure answers before anything is installed, and Cancel while downloading. |

- App and Agent updates stay separate: the hub reads `updates:*` and
  `nodes:agentUpdateOverview` / `nodes:getAgentAutoUpdate`; Agent updates still
  run from Agent Control ("Update Agents…" opens it), one computer at a time,
  with their existing checks. Nothing updates a fleet at once.
- Every sentence is backed by recorded behaviour: the shutdown answer is the
  217-H review; "1 to 2 minutes" and the Helper's administrator approval are
  the 217 RC acceptance (about 80 s of copying, two UAC prompts); the Agent
  interruption text is the existing Update confirmation's.
- Another channel's newer build is a notice, never an offer: "AnxHost never
  switches channels for you".
- Model: `src/shared/updateExperience.js` (pure, Node-tested). Styles:
  `account.css`, tokens only (design-token check passes).

Validation (2026-11-27):

| Check | Result |
| --- | --- |
| `update-experience-smoke` (new, 20 checks: E1-E9, A1-A4, H1-H3, I1-I4) | PASS 20/20 |
| `update-hub-ui-qa` (new, real app, 9 checks UH1-UH9, Dark and Light screenshots) | PASS 9/9 (added to the release tier) |
| `phase9-ui-qa` (the folded verification row) | PASS 5/5 |
| `anxhost-design-tokens-smoke` | PASS |
| Capability inventory: 1,580 rows (7 new, all ticked after their checks), 0 unmapped | PASS |
| Found in review of the screenshots: This PC's Agent read "Unknown build" | Fixed: "Same build as this app" (A3) |

## 218-A ISTU across workflows

The shared confirmation (`createSecurityConfirmation` / `confirmDestructiveAction`)
accepts an optional `impact`. It renders, in one fixed order, What happens,
Computer, Permission, Servers, Your data, How long and If it fails
(`src/shared/istuImpact.js`). Callers without it render as before. No
confirmation was removed or weakened: "Confirm destructive actions", Guided
Mode and typed phrases behave exactly as in Build 217 (`update-experience-smoke`
I4 pins the rule).

Applied where the facts are already stated by the code beside the dialog:

| Workflow (brief) | Confirmation |
| --- | --- |
| Installing and pairing Agents, connecting computers | Allow another computer to reach this Agent; Remove this connected system (both entry points) |
| Updates and recovery | Update the Agent on a computer (the computer, profile, services and fallback rows moved to the shared block; build rows kept); Update all Agents; Stop / Restart a remote Agent; local Agent stop, force restart, repair, update, uninstall startup, reset |
| Creating and running game servers | Stop / Restart / Force Stop; Update server files (SteamCMD); Delete; Forget |
| Backups and restoration | Restore this backup |
| Docker | Kill / Remove container; Remove volume; Docker cleanup |
| Network access | Share a server (Tailscale or internet) |
| Phone Access | Remove a phone; Remove all phones; Turn off |
| App updates | The update dialog and Settings › Updates (218-C/E) |

Kept on purpose: onboarding step titles ("Local Owner", "Prepare Node") are
used the same way on the Security page and the public website; each step
already has a plain description. Renaming them in one place would make the app
disagree with itself.

Tests ported for an approved requirement change (the shared labels): the
Agent update dialog's "Services" row is now "Servers", and the computer,
permission and failure rows come from the impact block.
`agent-update-ux-smoke` U4 and `build215-ui-qa` F1 assert the new labels; U4
also now checks the permission and failure rows.

## 218-G Build 217 leftovers

| Item | Result |
| --- | --- |
| Template author shown as "AnxOS" | **Fixed (display only).** Cards, lists and the command palette show "AnxHost" for the exact legacy author; the catalog keeps "AnxOS" in all 50 templates; search matches both names. `template-author-display-smoke` (3), `marketplace-search-smoke` S6. |
| Existing startup-sound preferences | **Unchanged, by design.** Saved choices are never rewritten (217-H). The owner's install still has the sound on because its settings file says so; Settings › Startup turns it off. No silent change. |
| New-domain sign-in, activation and password recovery | **Needs the owner** (their account). Not done. |
| Supabase Site URL and redirect list (emails fall back to pages.dev) | **Needs the owner's approval** (production auth policy). Not changed; Build 217 approvals do not carry forward. |

## 218-H Node 01 readiness

- Add Computer gains a "Before you start" list: same network or tailnet,
  the code works once and expires after 10 minutes (`PAIRING_CODE_TTL_MS`), pairing
  doesn't start, stop or change any server, and if it fails this PC doesn't
  save the computer (verified in `pairNodeFromCode`: the record and key are
  written only after the Agent answers with its identity).
- `node01-readiness-smoke` (new, hermetic): two real Agent processes in a temp
  folder stand in for Node 00 and Node 01. R1 add by code only; R2 add a second
  later, the first untouched (record, key, identity); R3 a used or malformed
  code is refused and saves nothing; R4 the update overview lists both with a
  plain reason; R5 "Update all" never runs two computers at once and stops at
  the first failure (not covered by any earlier test); R6 re-pairing keeps the
  id and name. PASS 6/6. The earlier `multi-node-fleet-smoke` (isolation, outage,
  offline removal, rejoin) still passes.
- **For the real Node 01:** if it runs Windows, its Agent updates by installing
  AnxHost on it (desktop-pushed Agent updates are for Linux computers, R4 shows
  this as "Updated another way"). If it runs Debian or Ubuntu, install the
  Agent package; updates from this app then need a key-based SSH profile and,
  for a package install, sudo without a password.
- No real machine was contacted, provisioned, changed or updated.

Validation for 218-A/G/H (2026-11-27): `update-hub-ui-qa` 10/10 (UH10: impact
rows in the shared order, Escape still cancels; the dialog is opaque once its
open animation ends), `agent-update-ux-smoke` 10, `marketplace-search-smoke` 6,
`template-author-display-smoke` 3, `node01-readiness-smoke` 6/6,
`multi-node-fleet-smoke`, `frozen-identifiers`, `anxhost-brand-allowlist`,
`onboarding`, `onboarding-fresh-install`, `node-connection-workflow`,
`independent-agent-architecture`, `node-token-workflow`, `mobile-gateway`,
`agent-update-manager`, `permission-matrix`, `dependency-preparation`,
`anxhost-design-tokens`: PASS. Capability inventory 1,580 rows, 0 unmapped.
`build215-ui-qa` was edited (one assertion's label) but not run: it needs Docker
Desktop and the disposable `anx215-a` node.

## 218-I Stabilization and RC preparation

### Security and data-handling review

- **New IPC:** `updates:cancel-download` (settings:write, owner only) and
  `updates:history` (system:read). Both are in the permission matrix
  (`permission-matrix-smoke`: 80 families, 422 channels) and go through the
  existing `requirePermission` guard. No other IPC, preload alias or Agent
  route changed.
- **Authentication, authorization and confirmations unchanged.** The Agent
  overview in Settings › Updates uses the existing `nodes:agentUpdateOverview`
  (unlocked owner, settings:write); others see "Unlock AnxHost…" or "Only the
  owner…". Every confirmation still asks under the same rule
  (`update-experience-smoke` I4); impact rows only add text.
- **Update integrity unchanged or stronger.** Checksum, size and Authenticode
  checks, the busy guard and the shutdown handoff are untouched; the channel
  guard only refuses more. A cancelled or corrupted download never reaches
  "downloaded" (X1, X3).
- **No sensitive data in new records or screens.** `app-update-history.json`
  keeps versions, builds, event names and codes only, validated by pattern
  (H1 caught and fixed a version field that would have passed a URL). Agent
  rows show names and builds that the Agent Control page already shows. All
  new renderer text goes in with `textContent`.
- **No production change.** No push, signed build, deployment, Supabase,
  DNS, workflow, signing or Agent change on a real computer. No other AnxLabs
  repository was modified.

### Upgrade compatibility

- Frozen identifiers unchanged (`frozen-identifiers-smoke` PASS). Settings,
  `updates.json` (schema 2, unchanged) and the Agent protocol are unchanged.
- The history is a new, separate file; Build 217 ignores it if the user goes
  back, and the updater never depends on it.
- Build 216 and 217 clients update as before: their metadata carries the
  same "Private Alpha" channel the guard matches (`website/config.js`,
  `write-update-manifest.js`).

### Final gate

**`RC_FAIL_FAST=0 npm run rc:validate`** on `e4c2e6df` (clean tree,
21:33 to about 21:50 -07:00): **443 of 448 passed, 5 failed.** Each failure was
investigated alone:

| Suite | Cause | Result |
| --- | --- | --- |
| `docker:smoke` | Caused by 218-A: the Docker workspace guard reads `createSecurityConfirmation({ title: "Remove Docker volume?"` on one line, and the impact change had split the call. | Fixed in the product (one-line call with `impact`); PASS |
| `ui:network-page:smoke` | Caused by 218-C: the guard requires `app.js` directly after `connectivityPresentation.js`; the new models sat between them. | Fixed (models load first); PASS |
| `backup-file-fixes:smoke` check 7 | Harness gap: the restore confirmation's sandbox lacked the new `getInstanceNodeLabel`. | Stub added, assertions unchanged; PASS 10/10 |
| `startup-minimum:smoke` M7 | **Environmental.** M7 matches `\n` in `app.js`; this worktree was checked out with `core.autocrlf=true`, so the working copy is CRLF while git stores LF (`git ls-files --eol`: `i/lf w/crlf`). Run against the committed `app.js` from HEAD: **PASS 7/7.** CI checks out LF. | Not changed |
| `device-architecture:smoke` | Timed out at 120 s during the sweep; alone it passes in 7 s. It reads hardware sensors and touches no Build 218 code. | Load-only; PASS alone |

Fixes committed as `dba19f94`. After them: `docker`, `ui:network-page`,
`backup-file-fixes`, `update-experience`, `template-author-display`,
`agent-update-ux`, `update-hub-ui-qa` (10/10) and the capability inventory
(1,580, 0 unmapped) PASS.

**Release tier** (`release-validation.js --tier=release`, all 158 checks,
run fresh on `563f9795` with a temporary keep-going copy of the runner that
was removed afterwards; nothing reused): **158 of 158 passed** (about 22
minutes), including every real-app suite: `update-hub-ui-qa` 10/10,
`anxhost-theme-ui-qa`, `acceptance-fixes-ui-qa`, `phase9-ui-qa`,
`window-close-ui-qa`, `servers-list-polling-ui-qa`, the Setup layout suite and
the rest. Tree clean at start and end. A first attempt stopped at its first
check because I appended to this handoff during the run (dirty-tree guard);
it was rerun without touching files.

**Not run:** `build214-ui-qa` and `build215-ui-qa` (not in the release tier;
they need Docker Desktop and the disposable `anx215-a` node, and starting
Docker Desktop also starts the owner's own containers). One `build215-ui-qa`
assertion was ported to the new "Servers" label (218-A). The `.deb` and Linux
package checks run in CI.

## Time

| Phase | Start | Finish |
| --- | --- | --- |
| Context, contracts, plan | session start (about 20:45 -07:00) | 21:04 |
| 218-F, C/E, A, G, H (checkpoint commits) | 21:04 | 21:33 |
| 218-I gate (rc:validate, fixes, release tier) | 21:33 | 22:13 |
| **Build 218 to the RC gate** | about 20:45 | **22:13 (about 1 h 30 min)** |

## Commits (local, not pushed)

`be596c02` 218-F · `f6f07b03` 218-C/E · `7c2a1a0b` 218-A/G/H · `e4c2e6df`
version and notes · `dba19f94` gate fixes · `563f9795` gate record · plus the
final handoff commit.

## RC1 readiness after the SAUS hold (2026-11-28)

The owner held RC1 on 2026-11-27 to make SAUS production-ready, then
decoupled SAUS production activation from Build 218 on 2026-11-28: Build 218
ships on AnxHost's existing trusted updater.

| Check | Result |
| --- | --- |
| Build 218 code | Unchanged since the gate (`3498781a`); this re-check changed only `docs/KNOWN_LIMITATIONS.md` and this handoff |
| SAUS code in Build 218 | None. `sausUpdateAdapter.js` exists only on `claude/saus-anxhost-dev`, disabled in packaged builds |
| Updater | The Build 218 update path as gated: channel guard, real progress and Cancel, update history, Authenticode publisher check, graceful shutdown handoff to AnxHost Setup |
| ISTU and update-safety work | All 218-A to 218-H changes preserved |
| `dev` | Still `d1f93acd`; pushing `claude/anxhost-build-218` is a fast-forward of 7 commits plus this re-check |
| Validation | The 218-I evidence above stands (rc:validate, release tier 158/158), because no code changed; `git diff --check` and the release-docs check re-run for the documentation change |

SAUS is recorded as independent shared infrastructure awaiting production
acceptance (repository `AnxLabs/SAUS`, pull request #1 not merged). It is not
integrated into AnxHost in production, and Build 218 makes no SAUS claim.

## RC1 (signed): run 46193701470, commit `dbd9f80d`

Pushed to `dev` with the owner's approval (fast-forward `d1f93acd..dbd9f80d`)
and built by `windows-release.yml` (workflow_dispatch; publish skipped,
nothing released). All jobs green: static validation, RC validation (448/448
suites on Linux, including `frozen-identifiers`, `anxhost-setup-contract`,
`agent:package`, `local-agent:runtime`, `update-handoff` and `versioning`),
Windows (signed), Linux.

| Artifact | SHA-256 |
| --- | --- |
| `AnxOS-Control-Center-Setup-2.0-build218.exe` (441,583,056 bytes) | `ab70972ee09868f17b25c59d5c9840708c25a519fc998029f8a4361fea920539` |
| embedded engine (440,545,464 bytes, not published) | `a5be3f7ad82f98c86950292622b3a321832de26320d87e1376903b315d4c77b5` |
| `AnxOS-Control-Center-2.0-build218-portable.exe` | `2015ba002420e946c4c7883b9078f3c88f96c9b2ba4c2e140f48b733fe078b92` |
| `AnxOS-Control-Center-2.0-build218.deb` | `8975e26d6cf164f34b7699ac3d4e07e39b4201aa267971270ce0820d8315243b` |
| `AnxOS-Control-Center-2.0-build218.AppImage` | `0ff8d3cc680e3b7ca957a0abedbf28c0f13a0492491c68b5131d01cd8c7a8dc2` |
| `AnxOS-Agent-2.0-build218.deb` | `906d08dbf8b21f966cb6b1a6dbd4d323ff85eec863857cf5b96d0f7c9bd058eb` |
| `latest.yml` | `111164c5ca608cf01b9b16bc38859f8b7226a343cb5a0b7ee75c71dc6bfe37ca` |

- Setup, engine and portable Authenticode Valid (the pinned publisher,
  Microsoft ID Verified CS EOC CA 03, timestamped). The engine's SHA-256 is
  compiled into Setup, and the engine is neither Build 217's engine nor its
  Setup. Setup is 23,672 bytes larger than Build 217's (no packaging jump).
- `latest.yml` (SHA-512, size) describes Setup; the updater's
  `/setup.*\.exe$/i` matches exactly one asset. The publish job's manifest
  (7 assets), `SHA256SUMS` and `validate-release-artifacts.js` pass locally for
  `v2.0-build218`.
- Agent package (WSL Ubuntu 24.04, `dpkg-deb`) against published Build 217:
  `postinst`, `prerm`, `postrm`, the systemd unit, the sudoers rule,
  `/usr/bin/anxos-agent` and the bundled Node runtime are byte-identical; no
  CR byte in any text file; 2 new files (`istuImpact.js`,
  `updateExperience.js`); `agent-release.json` reports `2.0-build218` from
  `dbd9f80d`, clean tree.
- Frozen identifiers: `frozen-identifiers:smoke` 76 checks; engine and
  portable keep the product name "AnxOS Control Center", Setup reads "AnxHost
  Setup 2.0-build218".

## RC1 acceptance on the owner's PC (2026-11-28, after "confirmed")

- **Before:** installed Build 217; the Local Agent (Windows, no game servers)
  reported `2.0-build217`. App data (`%APPDATA%\AnxHub`,
  `%APPDATA%\AnxOS Control Center`, `%LOCALAPPDATA%\AnxHub`; 15,664 files)
  copied to `%LOCALAPPDATA%\AnxHost-RC-backups\before-build218-rc1-20261128-202133`
  with no failures.
- **Upgrade (Computer Use):** Setup showed "Installed Build 217 → New Build
  218", checked the installer's signature, asked before closing the app
  ("the Helper is stopped first"), replaced the files and finished with
  "Updated to Build 218 · Helper running". Setup was started as the same,
  non-elevated user by the shell (File Explorer is click-only for Computer
  Use); every Setup screen was driven by Computer Use.
- **After:** the Local Agent reports `2.0-build218` with the same installation
  id; the installed executable is Authenticode Valid; all 703 config files
  kept (none missing or added).
- **Acceptance:** About shows Build 218, Private Alpha, `dbd9f80`.
  Settings › Updates: up to date, This PC's Agent "Same build as this app",
  Anxlab Build 214 with its key sign-in note, VPS not connected, history kept.
  Check for Updates against the live feed (latest Build 217) offers no
  downgrade. Delete server (AnxRP) shows the shared confirmation block and
  Cancel leaves the server unchanged ("Delete canceled."). Home, My Servers
  (all computers, the offline VPS as "last known list"), Add Server ("AnxHost"
  authors), Docker, Files, Terminal, Backups, Network (Playit, 2 tunnels),
  Activity and Security load with real data. Closing to the tray and reopening
  returns the same window and process.
- **Logs since the upgrade:** no new error class; the 13 error lines are the
  pre-existing offline VPS (`127.0.0.1:47132`), 14 of which were logged in the
  26 minutes before the upgrade.
- **Observations (not blocking):** the Download Manager still lists two failed
  installs from 2026-11-27 (history written before the upgrade). On an RC the
  up-to-date wording ("Build 218 is the latest Private Alpha build") runs
  ahead of the feed, whose latest is Build 217 until publication.
- **Not tested:** the real sign-in on the new domain (owner's account), remote
  Agent updates (Anxlab needs key sign-in), Phone Access, a Windows Sandbox
  clean install.
- Status: 🟢 READY FOR PUBLICATION; the owner replied `🚀 publish`.

## Published (2026-11-28)

- The owner approved with `🚀 publish`. Records were pushed to `dev`
  (`dbd9f80d..8f73ee30`).
- `v2.0-build218` (annotated, "AnxHost Control Center v2.0-build218") was
  tagged on the accepted RC1 commit `dbd9f80d`. There was no RC2; the only
  rebuild was the tag run.
- **Release run** 46221038245 passed all five jobs (static validation,
  rc-validation, Windows, Linux, publish) and published 12 assets to
  AnxOS-Control-Center-Releases.
- **Published files**, downloaded and checked:
  - All 11 `SHA256SUMS` entries match; exactly one Setup asset, the one the
    updater picks.
  - Setup, its embedded engine and the portable are Authenticode Valid
    (timestamped); the engine's SHA-256 (`f052cf72…`) is compiled into Setup.
  - `latest.yml` (SHA-512, size) describes Setup; `update-manifest.json` reads
    2.0 Build 218 Private Alpha; the release notes are
    `RELEASE_NOTES_2.0-build218.md`.
  - The Agent package's `agent-release.json` names `dbd9f80d`, clean tree.
  - The tag run signs again, so the files differ from RC1's.

  | Asset | SHA-256 |
  | --- | --- |
  | Setup | `7cca2d353b4d8f70cc336156c6115efb71612cd707eb22f55ddd22b906d75ef6` |
  | Portable | `a69edd8949281171442d72f63f09da01677feb16bff639bf7130a77e6111df7a` |
  | Linux `.deb` | `1c1f23df039efc9815556299408fd152021e1ac6a1d64d1d28246e9e2ffcd605` |
  | AppImage | `5ea7f3a154ba769125343d9b945d665b65faf19405f0de4746c42873c45fe33f` |
  | Agent `.deb` | `13c511334ab57d2d1f2a6ea22f5a55ade3d347dae3a6f98b22c90e4b7b097f4a` |

- **Promotion run** 46223181721 passed every step: website metadata commit
  `5d4b6862` on `dev`, Stable Latest in both repositories, the Releases README
  managed section, and the guarded Pages deploy 46223208165 (success).
- **Public checks:** both repositories report Latest `v2.0-build218`; the
  updater's `latest.yml` and `update-manifest.json` at `releases/latest` are
  Build 218; `anxhost.anxlabs.net` config (`build: 218`,
  `releaseTag: v2.0-build218`), Home and Download name Build 218;
  `website-launch-check --stage=switched` passes 15 of 15; the download API
  sent all 48 sampled requests (4 platforms, 6 each, on both hosts) to the
  Build 218 files.
- SAUS was not part of this release; it stays an independent project
  awaiting production acceptance (`AnxLabs/SAUS` pull request #1, open).

## Next (needs the owner)

1. **Build 218 is published** (above). Nothing is pending for the release.
2. **SAUS (separate from Build 218):** merge of `AnxLabs/SAUS` pull request
   #1, the key ceremony (D1 signing computer deferred), the R2 feed, then
   per-app wiring in a later build. Campaign 026 is superseded by the
   `claude/saus-anxhost-dev` adapter branch.
3. **SAUS ALSP rule:** fast-forward of `anxlab-work/agent/codex-5746a7` by
   `abc4047`, by the ALSP owner.
4. **Account checks:** a real sign-in, activation and password recovery on
   `anxhost.anxlabs.net` (the owner's account).
5. **Supabase:** whether to fix the Auth Site URL and redirect list (production
   auth policy; approval needed).
6. **Startup sound:** the owner's own install keeps "on" because its settings
   file says so; turn it off in Settings › Startup if wanted.
7. **Node 01** (expected 2026-11-29): real hardware testing needs separate
   authorization. Tell AnxHost which OS it will run (Windows: Agent updates by
   installing AnxHost there; Debian/Ubuntu: Agent package and a key SSH profile).
