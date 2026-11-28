# AnxHost and the shared AnxLabs services (ISTU, SAUS, Release Fabric, ALSP)

Verified 2026-11-27 for Build 218 by reading each source. Nothing outside
this repository was changed. This replaces nothing in
`docs/ASRE_INTEGRATION_STATUS.md` (Build 212); it records what has changed
since and what AnxHost owns now.

## Sources read

| Service | Source | State on 2026-11-27 |
| --- | --- | --- |
| ISTU | Sona, `A:/AnxLabs/10-Products/Sona-campaign027/4606a082ce71/codex-1c59f0` (branch `anxlab-work/agent/codex-1c59f0`, `f7a45462`): `docs/release/m1-istu-1-zero-confusion.md` to `m1-istu-4-seamless.md`, `backend/app/command_safety.py`, `frontend/src/components/Onboarding.tsx` | Four milestones done 2026-11-11, not deployed |
| SAUS | AnxBrowse branches `isolation-test-environments` (`fdab329`) and `integration/anxbrowse-real-disposable-20261111` (`6e078a6`): `shared/saus`, `docs/SAUS-ARCHITECTURE.md`, `docs/APP-ADOPTION-CONTRACT.md` | Rust library `saus-core` 0.1.0; not on AnxBrowse `main` (0.19.0, `9cec67f`), whose `shared/saus` folder is untracked build output |
| SAUS adapter for AnxHost | This repository, branch `anxlab-work/agent/codex-c08cdb` (`aa84d9d3`, Codex Campaign 026), `docs/CAMPAIGN-026-CONTROL-CENTER.md` | Disabled, development-only; 16 runtime checks; ends 🔴 RELEASE BLOCKED; not merged |
| Release Fabric | `A:/AnxLabs/10-Products/Release-Fabric` `main` `20a3db5`; this repository's `release-fabric.checks.yml` | Local verification runner (Python 3.11) |
| ALSP | AnxBrowse branch `anxlab-work/agent/codex-5746a7` (`b15d788`): `shared/alsp/registry.py` | Fixed adapter sets only |
| AnxGraph | `anxgraph_start_here` for `anxos-control-center`; search "SAUS" | Codex claims for Campaigns 023, 026 and 027 (PROPOSED); all disposable, production blocked; nothing newer than 2026-11-12 |

## Who owns what

| Responsibility | Owner | AnxHost's part |
| --- | --- | --- |
| How things feel to use (plain words, sensible defaults, progressive disclosure, visible safety) | **ISTU** (a philosophy, no shared code) | Applied in AnxHost's own renderer (Build 218-A, 218-C/E) |
| Signed release manifests, staging, activation journal, health acknowledgement, rollback, replay floor | **SAUS** | None yet: AnxHost does not reimplement any of it |
| Building, signing and verifying release artifacts; choosing and caching checks | **Release Fabric** and the GitHub `windows-release.yml` workflow (authoritative for the signed desktop installers) | `release-fabric.checks.yml` maps AnxHost's existing checks |
| Release readiness, dependencies, compatibility, evidence, blockers | **ALSP** | Not registered (see "Missing contracts") |
| Update discovery, download, verification and install handoff today | **AnxHost** `src/services/updateManager.js` | Kept, made SAUS-ready in Build 218 |
| Agent updates on other computers | **AnxHost** `src/services/agentUpdateManager.js`, `remoteAgentUpdateService.js` | Kept; SAUS architecture puts remote server and Agent updates outside a desktop update API |
| Installation | The Rust AnxHost Setup carrying the signed NSIS engine (Build 216-D) | Unchanged |

## ISTU: what AnxHost takes from Sona

| Sona milestone | Sona's rule | AnxHost adaptation |
| --- | --- | --- |
| 1 Zero confusion | Fewer things at first sight, nothing powerful removed; show a chip only when it is not the default; fold location details | Default views answer the question; technical facts move behind a "Details" disclosure; nothing is removed (the capability inventory stays complete) |
| 2 Intent first | The person names the outcome; Sona picks the tool | Start from what the user wants ("update this app", "add a computer") and say which computer it affects |
| 3 Invisible complexity, visible safety | Harmless actions stop asking; sensitive actions say their effect in plain words, not "Sensitive or destructive command" | Every consequential confirmation states what happens, which computer, what permission, whether servers stop, whether data is kept, what happens if it fails. **No confirmation is removed**: AnxHost actions change servers and other computers, so the "stop asking" half is not adopted |
| 4 Seamless everywhere | Device sweep: overflow, reachability, console errors | Existing theme, layout and phone suites run on the touched screens |

Sona's components are React/TSX. AnxHost's renderer is plain JavaScript
without a framework (Build 216 owner decision), so no component is copied.
`docs/HANDOFF_BUILD212.md` reached the same conclusion.

## SAUS: why it is not AnxHost's production update path yet

The SAUS architecture and the adoption contract set these preconditions. None
is met for AnxHost today:

1. **A home outside AnxBrowse's branches.** `saus-core` lives only on
   unmerged branches. AnxHost cannot ship a dependency on them.
2. **Version + build ordering.** SAUS accepts `major.minor.patch` only.
   AnxHost releases are `2.0` Build `218`. Campaign 026 maps them losslessly
   for its test adapter (`adoption/identity.cjs`), but the contract says
   "an incompatible scheme needs a reviewed adapter/contract decision".
3. **Production trust.** Signed manifests need an owner-held Ed25519 key,
   rotation and revocation. Creating one is a signing-infrastructure change
   (ADP approval matrix). Campaign 026 used a public test seed only.
4. **Transport.** SAUS reads local fixture files; the static HTTPS feed is
   milestone M5.
5. **Order.** SAUS milestones put AnxBrowse's production pilot (M3) before
   other apps (M4), one app at a time, each owner-approved.

So Build 218 does **not**:

- create a second SAUS engine (no Ed25519 manifests, journals or staging in
  AnxHost);
- merge or rebuild Campaign 026;
- move any user to another channel or another update mechanism.

## What Build 218 does to be SAUS-ready

These follow the adoption contract's rules and keep the existing owners:

| Contract field | Build 218 change |
| --- | --- |
| versions ("preserve the app's ordering, build number, channel") | A release on another channel is never offered as an update (218-F). Version + build ordering unchanged. |
| lifecycle ("require fresh observed health, then confirm") | Unchanged mechanism (`pendingInstall` becomes `launch-confirmed` only when the new build runs), now also written to an update history. |
| recovery ("failed or unconfirmed activation recovers locally") | Unconfirmed installs, failed and cancelled downloads are recorded and shown with plain recovery steps; nothing reports success that did not happen. |
| handoff and evidence | Update history entries hold versions, builds, outcomes and codes only: no paths, URLs with tokens or credentials. |

## Missing contracts (for their owners; nothing changed in their repositories)

| Owner | Missing | Needed for |
| --- | --- | --- |
| SAUS | Merged home; version + build ordering extension; HTTPS transport (M5); production key custody | Any production AnxHost adoption |
| SAUS / AnxHost | A Windows installer activation adapter that keeps the Authenticode publisher check and the graceful shutdown handoff (Campaign 026 covered a development app directory, not the signed installer) | M4 for AnxHost |
| ALSP | Accept a descriptor without an `updates` adapter (today every accepted set names one) | Registering AnxHost truthfully before an adapter ships |
| ALSP | Component compatibility data (desktop build, Agent build, protocol) | Reporting "update the Agent first" style ordering |
| Release Fabric | Optional tasks for the Windows signed build and the Agent `.deb` | RF as the orchestrator of record; GitHub stays authoritative until then |

## Owner decisions

1. Merge Campaign 026's disabled adapter (`anxlab-work/agent/codex-c08cdb`)
   into `dev`, or keep it on its branch. It is 16 commits on a Build 210 base;
   its `main.js` and `updateManager.js` hooks are inert without
   `--campaign026-disposable`.
2. SAUS key custody, and when AnxBrowse M3 and AnxHost M4 are scheduled.
3. Where SAUS and ALSP live once they leave AnxBrowse's branches.
