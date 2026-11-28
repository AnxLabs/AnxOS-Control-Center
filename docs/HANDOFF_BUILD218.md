# Build 218 handoff — Operation Unity

Plan: `PLANS.md` (Build 218 section). Protocol: `AGENTS.md` (ADP).
Contracts: `docs/anxhost/SHARED_SERVICES_CONTRACT.md`.

## Status

| Phase | State |
| --- | --- |
| 218-0 Context and plan | **Complete.** Baseline verified, branch created, plan written. |
| 218-B/D Contracts | **Complete** (documentation; no other repository changed). |
| 218-F Update safety | **Complete; local checkpoint commit.** |
| 218-C/E Unified update experience | Pending |
| 218-A ISTU across workflows | Pending |
| 218-G Build 217 leftovers | Pending |
| 218-H Node 01 readiness | Pending |
| 218-I Stabilization and RC preparation | Pending |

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
