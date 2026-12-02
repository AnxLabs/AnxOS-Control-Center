# Build 219 handoff — Operation Blueprints

Plan: `PLANS.md` (Build 219 section). Protocol: `AGENTS.md` (ADP).

## Status

| Phase | State |
| --- | --- |
| 219-0 Context and plan | **Complete.** Baseline `9bf3c00f` verified; worktree fast-forwarded to it (`--ff-only`). |
| 219-A Blueprints (A1–A5) | **Complete; local checkpoint commits** `e406093b`, `50ac7a1a`. |
| 219-B AnxHost Relay | **Complete as Experimental; local checkpoint commit** `a7971e44`. Internet testing not done (needs a public gateway, owner approval). |
| 219-C stage 1 (both Releases names) | **Complete; local checkpoint commit** `c52486e6`. |
| 219-C stage 0 (rename-redirect test) | **Prepared, not run** (`a75feb23`). Waiting for the owner's approval to create, then later delete, the disposable repository. |
| 219-C stage 2 (production rename) | **Not in Build 219**, as planned. |
| 219-D Infrastructure readiness | **Complete, read-only** (`4d4289fb`). No machine changed. |
| 219-E Stabilization and RC preparation | **Local work complete.** Version 219, release notes, known limitations and docs (`7147981a`); gate passed (below). Stopped at the signed RC1 approval gate. |

## Repository

- Branch `claude/anxhost-build-219-blueprints-ec7aac` (worktree). It started on
  an old Build 210 commit (`8745dcce`, an ancestor of `dev`) and was
  fast-forwarded to `9bf3c00f`; nothing was reset.
- Nothing is pushed. Workflows, signing and the website deployment are
  unchanged.

## 219-A Blueprints

What it is and its rules: `docs/anxhost/BLUEPRINTS.md`.

- Format `anxhost.blueprint` v1: allow-listed keys only, reviewed Marketplace
  template ids, secret references only, no commands, paths, images or URLs
  (`src/shared/blueprintModel.js`).
- Planning classifies findings as block / approve / warn
  (`src/shared/blueprintPlan.js`); the main process re-checks approvals.
- Deployment reuses the Marketplace's `installTemplate` job and the backups
  route; dependency order, partial success, retry, cancel at safe boundaries,
  honest recovery after a crash, removal that keeps servers by default
  (`src/services/blueprintService.js`).
- Page: Run › Blueprints (library, editor, save servers as a Blueprint,
  ISTU wizard: computer → review → configure → approve → deploy, deployment
  cards) (`src/renderer/blueprintsPage.js`, `src/renderer/anxhost/blueprints.css`).
- The Blueprint store honours `ANXHUB_CONFIG_DIR`, so QA runs never touch the
  real profile.
- The 13th sidebar entry made the rail overflow a 640 px-high window by
  20 px; short windows now use the small control height (`shell.css`).
- Tests: `blueprint-smoke` (M1–M12, P1–P8, S1–S5, D1–D5),
  `blueprints-ui-qa` B1–B8 (release tier). Shell suites ported for the
  approved new entry (`anxhost-shell-ui-qa` S2 labels and counts,
  `sidebar-navigation-groups-ui-qa`).

## 219-B AnxHost Relay

Details, states and the criteria to leave Experimental:
`docs/anxhost/SELF_HOSTED_EDGE.md`.

- The Relay is the existing AnxNet public gateway (`src/anxnet/edge.js`), not
  a new backend. The Sharing page reads the desktop's AnxNet status: setup
  required, no gateway, gateway unreachable (with the link's message), idle,
  connected / N shared. Confirmed routes become Relay services with the
  gateway's address; unconfirmed ones read "Reopening".
- **Bug fixed:** the Sharing page showed the snapshot's first service for any
  provider, so a Playit address appeared under AnxHost Relay. Services now
  belong to a provider only by `providerId`, and Playit's fallbacks apply only
  to Playit (`src/shared/publicAccessAttribution.js`). `relay-attribution-ui-qa`
  A1/A2 failed on the old `app.js`.
- Never selected automatically; automatic exposure planning treats it as
  unavailable. No keys, grants or fingerprints reach the snapshot (R9).
- Tests: `relay-provider-smoke` R1–R9, `relay-attribution-ui-qa` A1–A3.

## 219-C Releases repository

Plan and what was built: `docs/anxhost/RELEASES_REPOSITORY_RENAME_PLAN.md`.

- One rule (`src/shared/releaseRepository.js`): new name first, legacy only
  after 404 or no answer; 401/403/5xx or a failed validation is final;
  explicit overrides are the only source.
- Desktop updater, desktop Agent package update, Agent CLI check and the
  Linux update helper follow it. The website accepts either exact name and
  refuses a third; its discovery stays on the configured name until stage 2.
- Browser links and publishing keep the legacy name until the rename.
- Frozen identifiers: FI-UPD-03/06 now point at the legacy constant; FI-UPD-13
  (new name), 14 (helper), 15 (Agent CLI) added.
- Tests: `release-repository-fallback-smoke` F1–F6 (every client's 218 code
  fails it); `versioning`, `release-promotion` and `frozen-identifiers`
  smokes ported to the shared constant.
- Stage 0: `scripts/releases-rename-redirect-probe.js` (read-only) passed
  7/7 against the real Releases repository; the new name answers 404 today.

## 219-D Infrastructure

`docs/anxhost/INFRASTRUCTURE_READINESS_219.md`. All Agents on `2.0-build218`
and healthy. The VPS tunnel is down (hand-started, not persistent) and the
VPS has a pending-reboot flag. Node 01 is not configured on this desktop; its
OS is not assumed.

## 219-E validation (executed 2026-12-02)

| Check | Result |
| --- | --- |
| `RC_FAIL_FAST=0 npm run rc:validate` on `be25092f` | **PASS 451/451** (1000 s). |
| `npm run qa:release` on `5f9e63ab` | **PASS 160/160** (1387 s), including `git diff --check`. |
| `node --check` on every changed JavaScript file | Pass (inside the suites above and run per file while editing). |

The only change after `be25092f` is a real-app test file, which
`rc:validate` does not run.

Fixes the gate found, each a local checkpoint commit:

- `999ab869`: `app.js` read `window.AnxPublicAccessAttribution`, which
  doesn't exist in `sharing-fixes-smoke`'s VM. It now uses the bare global,
  like the other shared renderer modules, and the smoke loads the module.
- `be25092f`: `renderer-free-identifier-smoke` allow-lists the new script
  global.
- `5f9e63ab`: `anxhost-network-ui-qa` N3 clicked Run Diagnostics after a
  fixed 1.5 s wait, before the 2–3 s provider-status load enabled it. It
  failed the same way on the Build 218 base (`9bf3c00f`) the same day. It now
  waits for the button to be enabled and asserts that it was. No other
  assertion changed.

**Existing leak (not caused by 219):** the developer's real Local Agent
(127.0.0.1:47131) refused 148 requests during the 219 runs. Every one came
while `node:lifecycle`, `device-architecture`, `multi-node:fleet`,
`workload:transfer`, `node:connection-workflow`, `security:backup` or
`local-agent:pairing` was running. They come in `stats` / `instances` /
`dependencies/check` triples, which is Local Agent discovery. The same log
shows 149, 212 and 93 refused requests on the Build 216, 217 and 218
validation days. Build 219 does not change `nodeService`, `agentClient` or
those smokes. The token stopped every request, and nothing was changed on the
real Agent. This is recorded for a separate fix, as the 2026-11-14 lesson
requires.

## Deferred, honestly

- Relay internet acceptance (five criteria in `SELF_HOSTED_EDGE.md`).
- Relay routes are network-wide, not filtered by the selected computer.
- Multi-computer Blueprints and keeping servers in sync with an edited
  Blueprint (Build 220 fleet work, not started).
- Release scripts and workflows move to the new Releases name at stage 2.
- Smoke isolation: seven existing node and fleet smokes still reach the real
  Local Agent through discovery (see 219-E validation).
