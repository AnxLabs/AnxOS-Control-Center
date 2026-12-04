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
| 219-E Stabilization and RC preparation | **Local work complete.** Version 219, release notes, known limitations and docs (`7147981a`); gate passed (below). Signed RC1 built (run 46831189524, `5f10940e`), installed and accepted on the owner's PC: **RC1 blocked** by three Build 219 wording defects (below), fixed. Signed RC2 built (run 46956543926, `3de72fe4`) and installed: **RC2 blocked** by one Blueprint editor defect (below), fixed in `bfa655bf`; the Docker totals fix `ab2cf7bf` was added at the owner's request. Signed RC3 built (run 47035289542, `ab2cf7bf`) and installed: **RC3 blocked** by Blueprint editor defects (below), fixed in `7db5ceab` and validated. Signed RC4 built (run 47047711112, `982617f4`), verified and installed: **RC4 blocked** by Blueprint defects (below), fixed in `09760c7d`, `1430e37c` and `273ee4ec`, and validated. Signed RC5 built (run 47264767959, `c9b320fd`) verified and installed: **RC5 blocked** by defects older than Build 219 in how the Local Agent is stopped, restored and shown (below), fixed in `681ce280` and `15f4306f` and validated. Signed RC6 built (run 47318827275, `2cd6e7d6`) verified and installed: **RC6 blocked** by what Agent Control, the Blueprint review, Home and Sharing said (below), fixed in `e0bd3ac5` and `fe08ca34` and validated. Signed RC7 built (run 47389353046, `a1604722`) and verified and installed: **RC7 blocked** by what Agent Control, Home, Sharing and My Servers showed (below), fixed in `a2af6870` and validated. RC8 needs approval to push and build. |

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

**Smoke leak to the real Local Agent (existed before 219, fixed here):** the
developer's real Local Agent (127.0.0.1:47131) refused 148 requests during the
219 runs, and 149, 212 and 93 on the Build 216, 217 and 218 validation days.
They all came from seven node and fleet smokes, through `saveNode`'s Local
Agent discovery. `pinAgentRoots` now isolates discovery by default, the four
suites that use their own config folder call `isolateLocalAgentDiscovery`, and
`test-helpers/forbid-real-local-agent.js` refuses and reports any connection
to that port. Covered by `local-agent-isolation-smoke` L1–L4 (L3 fails on the
old helper). See the 2026-12-02 entry in `AGENTS.md`.

## RC1 (signed): run 46831189524, commit `5f10940e`

The owner approved the push and RC1 on 2026-12-02. `dev` was fast-forwarded
`9bf3c00f..5f10940e` (12 commits) and built by `windows-release.yml`
(workflow_dispatch; publish skipped, nothing released). All jobs green:
static validation, RC validation (452/452 on Linux), Windows (signed), Linux.

| Artifact | SHA-256 |
| --- | --- |
| `AnxOS-Control-Center-Setup-2.0-build219.exe` (441,650,016 bytes) | `f78bd180c319e8623bfea515ced161d586f594e7f0fab92e6eaf2877c0fd7784` |
| `AnxOS-Control-Center-2.0-build219-portable.exe` (439,906,128 bytes) | `364f01e0fb9fab6b156e0d3426d2139393af2c106b6a90fd0e11d0749553f5f8` |
| `AnxOS-Control-Center-2.0-build219.deb` | `54a22ebc4e1c81b1e15453cbd25257e019c59fee84a6ca67ada019f5103db078` |
| `AnxOS-Control-Center-2.0-build219.AppImage` | `d1b697e1e84294d784c9e24e155866826cfdb9c9134db09abb6ecd82e1be5f02` |
| `AnxOS-Agent-2.0-build219.deb` | `ffee555d838b5041569d372004713f0b7813f245ee40868bed3943ac0ee005e6` |
| `latest.yml` | `fd193d0d823c1f35925a65904d28b10c9644493a0dbb86a8b038fb1453ae34e2` |

- Setup and portable: Authenticode Valid, timestamped. The subject is
  `CN=Anjo ROSIMO, O=Anjo ROSIMO`. The issuer is **Microsoft ID Verified CS EOC
  CA 04**; Build 218 had CA 03. Trusted Signing rotated its intermediate. The
  updater (`installerSignature.js`) and Setup's engine check (`engine.rs`) pin
  the CN and the issuer prefix "Microsoft ID Verified CS", so CA 04 passes
  both.
- CI verified the embedded engine's signature (engine SHA-256 starts
  `23764d7643eedd8b`, not Build 218's engine).
- Setup is 66,960 bytes larger than Build 218's (no packaging jump).
- `latest.yml` describes Setup (SHA-512, size 441,650,016).
- Agent package against published Build 218 (WSL Ubuntu 24.04, `dpkg-deb`):
  - Byte-identical: `postinst`, `prerm`, `postrm`, the systemd unit, the
    sudoers rule, `agent.env.example`, `/usr/bin/anxos-agent` and the bundled
    Node runtime.
  - `update-helper` changed (the dual-name change, 47 lines).
  - 5 new files: the Blueprint modules, `publicAccessAttribution.js` and
    `releaseRepository.js`.
  - No CR byte in any text file.
  - `agent-release.json` reports `2.0-build219` from `5f10940e` with a clean
    tree.
- Downloaded to `%LOCALAPPDATA%\AnxHost-RC\build219-rc1-run46831189524`.

## RC1 acceptance on the owner's PC (2026-12-02, after "confirmed")

- **Before:** installed Build 218; the Local Agent reported `2.0-build218`.
  App data (`%APPDATA%\AnxHub`, `%APPDATA%\AnxOS Control Center`,
  `%LOCALAPPDATA%\AnxHub`; 15,664 files) was copied to
  `%LOCALAPPDATA%\AnxHost-RC-backups\before-build219-rc1-20261202-111034` with
  no failures, plus a SHA-256 manifest of the 703 config files.
- **Upgrade (Computer Use):** Setup was started by the shell as the same,
  non-elevated user (Setup SHA-256 and signature re-checked first). It showed
  "Installed Build 218 → New Build 219", asked before closing the app ("the
  Helper is stopped first"), and finished with "Updated to Build 219 · Helper
  running".
- **After:**
  - The Local Agent reports `2.0-build219` with the same installation and
    device ids.
  - The installed executable is Authenticode Valid (issuer CA 04).
  - 703 config files, none missing or added. The 9 that changed are runtime
    writes (health checks, session refresh, the window record and AnxNet's
    re-issued roster).
  - The only errors logged since the upgrade are the offline VPS
    (`127.0.0.1:47132`).
- **Passed:**
  - About reads Build 219, Private Alpha, `5f10940`.
  - Settings › Updates: up to date; This PC's Agent is "Same build as this
    app"; Anxlab is Build 218 with its key sign-in note; history kept.
  - Check for Updates against the live feed (latest Build 218) offers no
    downgrade.
  - Blueprints:
    - Library with 4 examples; the Deployments tab is empty.
    - The deploy wizard for the Minecraft example on Anxlab shows real facts
      (Agent 2.0-build218, 12 cores, 7 servers and 23 containers kept), and
      Next is refused until the EULA is accepted ("Accept the Minecraft EULA
      to continue, or cancel.").
    - The website example blocks on the offline VPS ("Can't reach") and on
      this PC ("Docker isn't available").
    - On Anxlab it reaches Approve, showing the shared impact block, with
      Deploy disabled until the review box is ticked. Cancelled there:
      nothing was deployed.
    - Save servers as a Blueprint lists Anxlab's 7 servers and marks BMC4
      as unsaveable. Cancelled.
  - Sharing:
    - Playit is linked, with 2 tunnels.
    - The Relay reads "No gateway" and shows no Playit address.
  - Home, My Servers, Add Server, Docker (20 running), Files, Terminal,
    Backups, Activity, Security and Computers (AnxNet) load with real data.
  - Closing to the tray and reopening returns the same window and process.
- **Found (RC1 blocked):**
  1. Blueprint review, offline computer: "Memory needed 1 GB of Not set (Not
     set free now)". The renderer filled unknown totals with `formatMb`'s
     "Not set".
  2. The rendered Relay provider card never said Experimental. The flag was
     on the provider, but the card shows the scope and recovery text, and
     the static list that said "Experimental" is replaced on the first
     render.
  3. The Relay "No gateway" text told users to "See
     docs/anxhost/SELF_HOSTED_EDGE.md" (a repository file the installed app
     can't open) and named a panel, "Computers › AnxNet › Advanced", that
     doesn't exist.
  4. Pre-existing since the Public Access workspace, on the same card: "Only
     Playit.gg is currently supported." above five providers.
- **Fixed (local, after RC1):**
  - The plan words both resource lines (`describePlanResources`), so an
    unreported figure reads "(memory not reported)" or "(free space not
    reported)".
  - Experimental providers say "Experimental." on their card.
  - The Relay text names the real panel ("Relay, gateway and technical
    details") with no file path.
  - The stale sentence is gone.
  - Checks: `blueprint-smoke` P9 and `relay-attribution-ui-qa` A4 (both
    fail on `5f10940e`). `relay-provider-smoke` R2 was ported: it had
    asserted the repository path.

### Validation for RC2 (2026-12-02)

| Check | Result |
| --- | --- |
| `RC_FAIL_FAST=0 npm run rc:validate` on `905d0111` | **PASS 452/452** |
| `npm run qa:release` on `905d0111` | **FAIL** at `ssh-key-setup-smoke` (121 passed before it): "Malformed OpenSSH private key" |
| `npm run qa:release` on `c3a47f13` | **PASS 160/160** (1322 s), including `git diff --check` |

The `qa:release` failure was a test fixture. K7 generated its second host key
with raw ssh2 `generateKeyPairSync`, which gives an unusable ed25519 key about
1 run in 222 (Build 216-G, K10); the product already uses the checked
generator. `c3a47f13` uses the checked generator there. New check K11 fails
on the old file (2 raw generations). The smoke then passed 6 runs in a row.

During these runs the real Local Agent logged 15 refused requests, in groups
of 3 to 6, one group per real-app UI pass. These are the UI tests' known
residual from code with its own 47131 default (see the 2026-11-14 lesson).
The hermetic smokes contributed none.

## RC2 (signed): run 46956543926, commit `3de72fe4`

The owner approved the push and RC2 on 2026-12-02. `dev` was fast-forwarded
`5f10940e..3de72fe4` (4 commits: the RC1 record, the acceptance fixes, the SSH
fixture fix and the validation record) and built by `windows-release.yml`
(workflow_dispatch; publish skipped, nothing released). All jobs green:
static validation, RC validation (452/452 on Linux), Windows (signed), Linux.

| Artifact | SHA-256 |
| --- | --- |
| `AnxOS-Control-Center-Setup-2.0-build219.exe` (441,651,320 bytes) | `e80e492bbe7e7140f2e97ceda7496f6fa68c6348b19578815c5f39531e85d3e4` |
| `AnxOS-Control-Center-2.0-build219-portable.exe` (439,907,432 bytes) | `cea255226810bc8117033bbe5384ee5948f27b3afdb6a1036afd607b09bcc56d` |
| `AnxOS-Control-Center-2.0-build219.deb` | `b9871c7a40da03d74a5dd4ab76ef10b19fce8e60d61ee39efb4cdf78827818ad` |
| `AnxOS-Control-Center-2.0-build219.AppImage` | `59b0cd6951ae4a188f435ff01e2cfba704449547751a939855ee9dcfc139428b` |
| `AnxOS-Agent-2.0-build219.deb` | `c35d4d0a387449d1fd86ba5fc39448bfe34dd7e5c0aacbd95c2d7becc049d148` |
| `latest.yml` | `25728b0ef8b615ef46767cc29f2626d982a8acbe631551f457b568715b3a0c5d` |

- Setup and portable: Authenticode Valid, timestamped, `CN=Anjo ROSIMO,
  O=Anjo ROSIMO`, issuer Microsoft ID Verified CS EOC CA 04 (as RC1). CI
  verified the embedded engine's signature.
- Setup is 1,304 bytes larger than RC1's. `latest.yml` matches Setup's SHA-512
  and size. The Agent's `.sha256` file matches the package.
- Agent package against published Build 218 (WSL Ubuntu 24.04):
  - Byte-identical: `postinst`, `prerm`, `postrm`, the unit, the sudoers rule,
    `agent.env.example`, `/usr/bin/anxos-agent` and the bundled Node runtime.
  - Changed: `update-helper` (the dual-name change).
  - Same 5 new files as RC1. Nothing removed.
  - No CR byte in any text file.
  - `agent-release.json` reports `2.0-build219` from `3de72fe4`, clean tree.
- Downloaded to `%LOCALAPPDATA%\AnxHost-RC\build219-rc2-run46956543926`.

## RC2 acceptance on the owner's PC (2026-12-02, after "confirmed")

**RC2 blocked**: one new-in-219 defect in the Blueprint editor, fixed in
`bfa655bf`. Everything else passed.

**Install.** Backup first: all 15,662 app-data files (0 failed) and a hash
manifest of 703 config files, in
`%LOCALAPPDATA%\AnxHost-RC-backups\before-build219-rc2-20261202-193226`. Setup
found Build 219 (RC1) and offered Repair, the in-place route for the same
build. The owner approved both Windows administrator prompts. It ended
"Build 219 · Helper running". Before the app was opened, all 703 config files
were byte-identical. Task: running, no time limit, 3 restarts. The Agent
reports `2.0-build219` with the same device and installation ids and the same
token fingerprint. RC2 was therefore tested over RC1; the 218 to 219 upgrade
was tested with RC1.

**RC1's three defects, rechecked in their real states.** All fixed:

- Blueprint review for the offline VPS: "1 GB (memory not reported)", "About
  2 GB (free space not reported)", step blocked. For Anxlab: "1 GB of 15.4 GB
  (8.8 GB free now)", "About 2 GB of 185 GB free".
- The AnxHost Relay card starts with "Experimental." and names Computers ›
  AnxNet › Relay, gateway and technical details, which exists. Playit stayed
  the active provider.
- The Providers intro no longer says only Playit.gg is supported.

**Also passed.**

- About shows Build 219 and `3de72fe`. Updates offers no downgrade.
- Blueprints: the library, the wizard up to Approve (Deploy disabled until
  acknowledged, then cancelled), the EULA gate (not accepted), Deployments,
  and Save servers (cancelled). Duplicate and Delete were checked on disk.
  Nothing was deployed.
- Home, My Servers and a server page, Add Server, Computers, Agent Control,
  Docker, Sharing, Files, SSH, Backups, Activity, Security, Settings, search
  and the assistant panel load with data.
- Close to tray and reopen keeps the same process and page state.
- Logs: only the offline VPS, and one dropped keep-alive connection that Build
  218 logged too. The Agent logged no errors.
- After the session: no config file missing, 10 changed (runtime state) and
  one added (`blueprints.json`, an empty library).

**The defect.** The Minecraft version hint read `"LATEST" OR A VERSION SUCH AS
1.21.4.` Typing LATEST was refused with `services[0].minecraftVersion must be
"latest" or a version such as 1.21.4.` An empty name said `name is required.`
Cause, fix and lesson are in `AGENTS.md`. `blueprint-smoke` M13 and
`blueprints-ui-qa` B9 fail on the RC2 code.

**Seen, not caused by Build 219, fixed at the owner's request and included in
RC3 with their approval.** Docker's Stopped, Images and Volumes tiles always
showed "—" for a computer read through its Agent: `normalizeSummary` in
`src/services/agentClient.js` had kept only Running and Total since it was
written (`00e0f3fd`). The counts now pass through. A failed or timed-out read
(2.5 s limit) is unknown instead of an empty list, which would have shown as 0.
An Agent older than Build 219 still sends 0 for a failed read, and the app
can't tell that from a real 0. `docker-snapshot-counts-smoke` runs the docker
output through the shared snapshot, the Agent's route, agentClient and the tile
code. It failed 0/6 before the fix.

### Validation for RC3 (2026-12-02, on `bfa655bf`)

- `blueprint-smoke` 34/34, `blueprints-ui-qa` 11/11.
- `npm run rc:validate`: 452/452. The real Local Agent logged 0 new refusals
  during it.
- `npm run qa:release`: 160/160. The real Local Agent logged 9 refusals, all
  during the real-app UI suites (the known residual).
- `node --check` on every changed script and `git diff --check` are clean.

Again with the Docker fix on top, before it was committed:

- `docker-snapshot-counts-smoke` 6/6 and 17 related suites.
- `npm run rc:validate`: 453/453, 0 new refusals at the real Local Agent.
- `npm run qa:release`: 161/161, 9 refusals (the same residual).

## RC3 (signed): run 47035289542, commit `ab2cf7bf`

The owner approved the push and RC3, with the Docker fix included, on
2026-12-02. `dev` was fast-forwarded `3de72fe4..ab2cf7bf` (4 commits: the RC2
record, the Blueprint editor fix, the RC2 acceptance record and the Docker fix)
and built by `windows-release.yml` (workflow_dispatch; publish skipped, nothing
released). All jobs green: static validation, RC validation (453/453 on Linux),
Windows (signed), Linux.

| Artifact | SHA-256 |
| --- | --- |
| `AnxOS-Control-Center-Setup-2.0-build219.exe` (441,652,376 bytes) | `e73c4b42a96718a0ad94287bb0519fe0f31ba7fe4d25de36e2b2726d53cab9d9` |
| `AnxOS-Control-Center-2.0-build219-portable.exe` (439,908,464 bytes) | `3793ca4c18051bc63d543116bfc39e09adcb01bc04530d1cdf4639b566f7b032` |
| `AnxOS-Control-Center-2.0-build219.deb` | `680a2f5cc3bb7dea40e24c03bee935d3b91d5a3787516f3c6bb2334c78dc5183` |
| `AnxOS-Control-Center-2.0-build219.AppImage` | `97a9016c869adba61dc6c1efb33a9838fab1bc79e322e618f2d12830b8acafaa` |
| `AnxOS-Agent-2.0-build219.deb` | `a86234720cb2805d8116e1035044d9240aa74e605bacb1125dcb1d38ffb7eb0f` |
| `latest.yml` | `28dd490857d79a00d7b9364b748f7845732f4a417321677e18e10885df4f4a53` |

- Setup and portable: Authenticode Valid, timestamped, `CN=Anjo ROSIMO,
  O=Anjo ROSIMO`, issuer Microsoft ID Verified CS EOC CA 04 (as RC1 and RC2).
  CI's own signature check passed.
- Setup is 1,056 bytes larger than RC2's. `latest.yml` matches Setup's SHA-512
  and size. The Agent's `.sha256` file matches the package.
- Agent package against published Build 218 (WSL Ubuntu 24.04): the same result
  as RC2. Maintainer scripts, unit, sudoers rule, `agent.env.example`, launcher
  and Node runtime are byte-identical; `update-helper` changed; the same 5 new
  files; nothing removed; no CR byte in any text file. `agent-release.json`
  reports `2.0-build219` from `ab2cf7bf`, clean tree.
- Downloaded to `%LOCALAPPDATA%\AnxHost-RC\build219-rc3-run47035289542`.

## RC3 acceptance on the owner's PC (2026-12-02, after "confirmed")

**RC3 blocked**: four defects in the Blueprint editor, fixed in `7db5ceab`. One
of them, closing on a drag, affected every dialog and is older than Build 219.

**Install.** Backup first: all 15,668 app-data files (0 failed) and a hash
manifest of 704 config files, in
`%LOCALAPPDATA%\AnxHost-RC-backups\before-build219-rc3-20261202-215725`. Setup
found Build 219 (RC2) and offered Repair. The owner approved the Windows
prompts. It ended "Build 219 · Helper running". Before the app was opened, 702
config files were byte-identical. The other two, `nodes.json` and
`alerts.json`, were last written by the still-running RC2 after the backup and
before the install; only health timestamps and alert counters differ. Task:
running, no time limit, 3 restarts. The Agent reports `2.0-build219` with the
same device and installation ids and token fingerprint. RC3 was tested over
RC2; the 218 to 219 upgrade was tested with RC1.

**Fixes from earlier rounds, rechecked on screen.**

- Docker on Anxlab: 20 running, 3 stopped, 77 images, 13 volumes. The same as
  `docker` on the machine itself.
- Blueprint editor: hints show as written, `LATEST` is accepted, refusals name
  the field.
- Blueprint review: offline VPS ("not reported", blocked), this PC (Docker not
  running, blocked) and Anxlab.
- The AnxHost Relay card says Experimental and names the real panel.

**Also passed.**

- About shows Build 219 and `ab2cf7b`. Updates offers no downgrade.
- Saving four real servers as a Blueprint: no secrets or paths in the file.
  Planning it on Anxlab reported every port and name clash.
- Import: a file carrying a command was refused; a valid one was imported.
- The EULA gate (not accepted), Approve (Deploy disabled until acknowledged,
  then closed). Nothing was deployed, and the library was left empty.
- Home, My Servers and a server page, Add Server, Computers, Agent Control,
  Sharing, Network, Files, SSH, Backups, Activity, Security, Settings, search
  and the assistant panel load with data.
- Close to tray and reopen keeps the same renderer and page.
- Logs: only the offline VPS and two dropped keep-alive connections. The Agent
  logged no errors. No config file was lost; 10 changed (runtime state).

**The defects.**

- Backup values of 0 were saved as 24 hours and 7 backups, with no message.
  The Review step did show the saved values.
- Selecting text and letting go past the editor's edge closed it and discarded
  the input.
- "Install after" kept a renamed server's old name.
- Port clash and loop messages named internal keys.

Cause, fix and lesson are in `AGENTS.md`. `blueprint-smoke` M14 and
`blueprints-ui-qa` B10 fail on the RC3 code. The squeezed header of the shared
text prompt (Rename Blueprint and others) was fixed too (B3).

**Seen, older than Build 219, not changed.**

- The audit log records an action as "ok" when it is authorised, before it
  runs, so a refused Blueprint import reads "ok". Every action works this way.
- A server's Settings page shows its memory hint in capitals.
- Backups shows a raw policy code ("backup_age_exceeds_max_age_days").

### Validation for RC4 (2026-12-02, on `7db5ceab`)

- `blueprint-smoke` 35/35, `blueprints-ui-qa` 12/12.
- `npm run rc:validate`: 453/453, 0 new refusals at the real Local Agent.
- `npm run qa:release`: 161/161, 9 refusals (the same residual).
- `node --check` on every changed script and `git diff --check` are clean.

## RC4 (signed): run 47047711112, commit `982617f4`

The owner approved the push and RC4 on 2026-12-02. `dev` was fast-forwarded
`ab2cf7bf..982617f4` (3 commits: the RC3 record, the Blueprint editor and
dialog fixes, the RC3 acceptance record) and built by `windows-release.yml`
(workflow_dispatch; publish skipped, nothing released). All jobs green: static
validation, RC validation (453/453 on Linux), Windows (signed), Linux.

| Artifact | SHA-256 |
| --- | --- |
| `AnxOS-Control-Center-Setup-2.0-build219.exe` (441,653,048 bytes) | `b26ea74600cc9aa580d445548c37188c171373c391abf5866cdd6e854b4f4307` |
| `AnxOS-Control-Center-2.0-build219-portable.exe` (439,909,168 bytes) | `d77eabb82f6136065c1d1dfe2e655857bbe7a8259545465926dceb05603fc81a` |
| `AnxOS-Control-Center-2.0-build219.deb` | `8960f6e494947f97ef7e0101951ac2096c4871ae40f223a986a4a374f2f0f12f` |
| `AnxOS-Control-Center-2.0-build219.AppImage` | `b91b81f28fbdcd037de604e39992d7f57a27cd7437f593a25989526b57584fd0` |
| `AnxOS-Agent-2.0-build219.deb` | `bfeab46940d9a457d337a1e1ddb40a2c3fdde4a926e04a571e587ba71323b718` |
| `latest.yml` | `25843752d8016ee83c5dab675b5534a5dd7094d7f4b3c19ba8e61c1f2f0f634a` |

- Setup and portable: Authenticode Valid, timestamped, `CN=Anjo ROSIMO,
  O=Anjo ROSIMO`, issuer Microsoft ID Verified CS EOC CA 04 (as RC1 to RC3).
- Setup is 672 bytes larger than RC3's. `latest.yml` matches Setup's SHA-512
  and size; `latest-linux.yml` matches the AppImage and `.deb`. The Agent's
  `.sha256` file matches the package.
- Agent package against published Build 218 (WSL Ubuntu 24.04): the same result
  as RC3. Maintainer scripts, unit, sudoers rule, `agent.env.example`, launcher
  and Node runtime are byte-identical; `update-helper` changed; the same 5 new
  files; nothing removed; no CR byte in any text file. `agent-release.json`
  reports `2.0-build219` from `982617f4`, clean tree.
- Downloaded to `%LOCALAPPDATA%\AnxHost-RC\build219-rc4-run47047711112`.

## RC4 acceptance on the owner's PC (2026-12-03, after "confirmed")

**RC4 blocked**: defects in Blueprints, all in code new in Build 219 and never
published. Fixed in `09760c7d`.

**Install.** Backup first: 15,666 app-data files (0 failed) and a hash manifest
of 704 config files, in
`%LOCALAPPDATA%\AnxHost-RC-backups\before-build219-rc4-20261203-112907`. Setup
found Build 219 (RC3) and offered Repair. It ended "Build 219 · Helper running".
Before the app was opened, 702 config files were byte-identical; the other two
(`telemetry.json`, `alerts.json`) were written by the still-running RC3 before
the install. After the session no file was missing and 10 had changed (runtime
state). Task: running, no time limit, 3 restarts. The Agent reports
`2.0-build219` with the same device and installation ids and token fingerprint.
RC4 was tested over RC3; the 218 to 219 upgrade was tested with RC1.

**Passed.**

- All RC3 fixes on screen: dragging out of a dialog keeps it open, backup values
  of 0 are refused, "Install after" follows a rename, a port clash names the
  servers.
- Docker on Anxlab: 21 running, 3 stopped, 77 images, 13 volumes, the same as
  `docker` on the machine.
- Home, My Servers and a server page, Add Server, Computers, Agent Control,
  Sharing, Network, Files, SSH, Backups, Activity, Security, Settings, About
  (`982617f`), Updates, search and the assistant panel.
- Close to tray and reopen keeps the same renderer and page.
- Logs: only the offline VPS. The Agent logged no errors.

Nothing was deployed, the EULA was not accepted, and the library was left empty.

**The defects.** 1 and the library text in 2 were seen on screen. The rest were found by
reading all of the Blueprint code afterwards and proved with a failing check.

1. Two servers in one Blueprint could have the same name. Adding a template twice
   did this by default.
2. The library, skip messages and the secrets step showed internal keys
   ("after prometheus").
3. Clean-up force-removed running containers, although it says running servers
   are not removed.
4. If the server list couldn't be read, the name and port checks passed. The
   Marketplace reuses an existing server of the same template.
5. Clean-up treated servers it couldn't check as gone and dropped the record.
6. A failed install that left nothing kept its claim on the name. A server made
   by hand under that name could then be installed over or removed.
7. A retry didn't save a backup schedule that had failed, and reported
   "Deployed".
8. A retry after a partial clean-up replayed the old install job and created
   nothing. Two retries at once could start two runs.
9. A retry asked for the licence, secrets and disk space of servers that were
   already installed, and listed them as "Install …".
10. "Open in My Servers" and "Open in Docker" stayed on the selected computer.
11. In the editor, adding or moving a service turned a typed 0 into 24 or 7 and
    "abc" into "NaN". In the wizard, "I reviewed this plan" stayed ticked after
    another computer was chosen.
12. While a deployment ran, "What happened" closed every 2 seconds.

Cause and lesson are in `AGENTS.md`. `blueprint-smoke` M14–M16, P10, P11, S6, D3
and D8–D14 fail on the RC4 code, and so do `blueprints-ui-qa` B11 and B12. B13
could not get through its flow on the RC4 code (it timed out), so its separate
checks were not proved there one by one. B14 fails when the computer switch is
taken out. B13 runs a whole deployment, retry and clean-up in the real app; only
the calls that touch a computer are stand-ins. No deployment has run on a real
computer.

**Seen, older than Build 219, not changed.**

- Cancelling New Folder says "Folder name is invalid or empty."
- A page opened from another keeps that page's scroll position.
- The shared text prompt says "Security" above its title.

### Validation for RC5 (2026-12-03, on `09760c7d`)

- `blueprint-smoke` 47/47, `blueprints-ui-qa` 19/19.
- `npm run rc:validate`: 453/453, 0 refusals at the real Local Agent.
- `npm run qa:release`: 161/161. The real Local Agent refused 15 requests (9 in
  earlier rounds): two more Local Agent discovery bursts, when other suites'
  test apps were running. `createIsolatedQaEnv` sets no
  `agent-runtime.json`, so discovery in a test app asks the default port 47131.
  Test helper only, older than this fix, fixed afterwards (below).
- `node --check` on every changed script and `git diff --check` are clean.

### Real-app UI tests kept off the real Local Agent (2026-12-03, test code only)

- `createIsolatedQaEnv` points Local Agent discovery and the saved Agent
  address at closed ports. Only the fresh-install suite lets the app create
  `agent.json`.
- Every app a suite launches from the checkout loads
  `test-helpers/forbid-real-local-agent.js`, which refuses the connection. The
  suite then fails and names the caller. It also fails if the guard never loaded.
  A packaged app can't load the guard.
- `local-agent-isolation-smoke` L5 fails on the old helper (4 connections). L6
  covers the guard, L7 every script that launches the app.
- `npm run qa:release`: 161/161, 0 refusals at the real Local Agent. 15 real-app
  suites outside the tier passed too. Not run: `build214-ui-qa`,
  `build215-ui-qa` (Docker), `upgrade-from-215-ui-qa`,
  `mixed-version-215-agent-ui-qa` and the screenshot and performance scripts.
  `rc:validate` was not rerun in full.

The guard also caught a product defect, fixed next.

### The app's own entry as a target (2026-12-03, fixed for RC5)

"Windows Desktop" is the app itself (`application-host`). "This PC" is the
Local Agent, a different computer in AnxHost. An earlier version of this section
mixed them up and said modpack installs on "This PC" were stopped. They weren't:
Add Server refuses "Windows Desktop" by design, and "This PC" uses its Agent.

1. **The Marketplace disk check asked an Agent** (older than Build 219). With
   "Windows Desktop" as the target, View Install Plan asked 127.0.0.1:47131 for
   disk space. It reported "not available" without a Local Agent, and reached an
   unrelated one when there was one. `getSystemStats` now answers from this PC's
   disk when the target is the app itself. A connection test always asks the
   Agent: with a blank address, the first version of this fix let a wrong token
   pass (found in review, has a check that failed first).
2. **Blueprints offered "Windows Desktop"** (new in Build 219). From the code,
   its servers would have been created on the Local Agent, or failed without one,
   while name checks, backups and clean-up read the app's own list. The plan now
   refuses it with `AGENT_REQUIRED`, reads nothing for it, and says what to do.

`blueprint-smoke` P12 and D15, `blueprints-ui-qa` B5 and
`marketplace-provider-disk-preflight-smoke` failed on the old code. B5 used to
drive Configure and Approve on "Windows Desktop"; those checks are in B13 now, on
a computer with an Agent. The guard's exception for this caller is gone, and
`local-agent-isolation-smoke` L6 checks that no caller is excused.

Not changed: only the screen refuses a Marketplace install on "Windows Desktop".
The main process doesn't.

### Console menus disabled by every log refresh (2026-12-03, fixed for RC5)

`qa:release` failed once at `anxhost-theme-ui-qa` T3: the Stream and Lines menus
on a server's Console tab measured 4.17 contrast in the dark theme (AA is 4.5).
T3 had passed 11 times before, so it looked random. A probe of the running app
showed the cause: both menus were disabled for every background log request (every
two seconds), and every control fades over 140 ms. T3 measured one halfway.

The defect is older than Build 219 (it is in `v2.0-build218`). The menus now stay
enabled. A choice made during a request used to be impossible, and would have been
ignored, so `refreshInstanceLogs` loads it when the request ends, also while the
view is paused. `server-view-ui-qa` V10 fails on the old code (10 disabled changes
in 3 refreshes) and on a fix that only keeps the menus enabled. T3 is unchanged.

### Final validation for RC5 (2026-12-03, on `273ee4ec`)

- `npm run rc:validate`: 453/453. `npm run qa:release`: 161/161. The real Local
  Agent refused 0 requests across both.
- `blueprint-smoke` 49/49, `blueprints-ui-qa` 20/20, `server-view-ui-qa` 10/10
  (the last one was run on its own).
- Two earlier `qa:release` runs stopped. One was T3, above. The other was
  `acceptance-fixes-ui-qa` A2 (1 snapshot read in 7 s, 2 needed), while other
  programs kept the PC busy. Alternated with the committed code (`427896b7`), A2
  passed 5 of 5 runs with these changes and 4 of 5 without. No cause in the
  product was found. The check is unchanged.

## RC5 (signed): run 47264767959, commit `c9b320fd`

The owner approved the push and RC5 on 2026-12-03. `dev` was fast-forwarded
`982617f4..c9b320fd` (9 commits: the RC4 record and acceptance, the Blueprint
fixes, the test isolation, the app's own entry, the Console menus, docs) and built
by `windows-release.yml` (workflow_dispatch; publish skipped, nothing released).
All jobs green: static validation, RC validation (453/453 on Linux), Windows
(signed), Linux.

| Artifact | SHA-256 |
| --- | --- |
| `AnxOS-Control-Center-Setup-2.0-build219.exe` (441,657,896 bytes) | `49b37d2ffada2e26773a782a5e90a6041dcd77a8c01f7dbedd8751a0712d59f3` |
| `AnxOS-Control-Center-2.0-build219-portable.exe` (439,913,896 bytes) | `5af4545b47085b590abe13d4d5fec4af0bf1061b85b2026828ab2f4daca3937a` |
| `AnxOS-Control-Center-2.0-build219.deb` | `86c3e82af9ab1dccc38f290e98995b2f3f971d038e1798bdbf3dd109e9e74d1d` |
| `AnxOS-Control-Center-2.0-build219.AppImage` | `78fc39b3a9632e1e11fb79ea61bc74d68f20215b05d7b4f94d57a69f09d6f2f1` |
| `AnxOS-Agent-2.0-build219.deb` | `a9fddde4c85ba26786cda74f47b9fdfec338ba11daf4c8db74399b27c09fea94` |
| `latest.yml` | `35f65546a0336c7886a9d3dc6c43c977d7efb07768632113edef58561436202d` |

- Setup and portable: Authenticode Valid, timestamped, `CN=Anjo ROSIMO,
  O=Anjo ROSIMO`. The issuer is Microsoft ID Verified CS **AOC** CA 04 (RC1 to RC4:
  EOC CA 04). Trusted Signing rotates it; the PCA and root are the same, the chain
  builds with an online revocation check, and the app and Setup pin only the
  "Microsoft ID Verified CS" prefix.
- Setup is 4,848 bytes larger than RC4's. `latest.yml` matches Setup's SHA-512
  and size; `latest-linux.yml` matches the AppImage and `.deb`. The Agent's
  `.sha256` file matches the package.
- Agent package against published Build 218 (WSL Ubuntu 24.04): the same result
  as RC4. Maintainer scripts, unit, sudoers rule, `agent.env.example`, launcher
  and Node runtime are byte-identical; `update-helper` changed; the same 5 new
  files; nothing removed; no CR byte in any text file. `agent-release.json`
  reports `2.0-build219` from `c9b320fd`, clean tree.
- Downloaded to `%LOCALAPPDATA%\AnxHost-RC\build219-rc5-run47264767959`.

## RC5 acceptance on the owner's PC (2026-12-03 and 04, after "confirmed")

Installed over RC4 with AnxHost Setup, in place. At the end 704 of 704 config files
were present; 10 runtime-state files had changed (node list, telemetry, audit log and
similar). The installed program's signature is valid, the Helper task is running with
no time limit and 3 restarts, and the Agent reports `2.0-build219` with the same device
ID, Agent ID and credential fingerprint. Nothing was installed, deployed or accepted
on any computer.

**Passed:** the Blueprint editor and wizard up to Deploy (every RC1 to RC4 finding), Docker
totals against Anxlab's own (20, 3, 78, 13), Home, My Servers, Add Server, Computers,
Activity, a server's Overview, Console, Files and Backups, the Console menus, Sharing and
Relay, Files, Terminal, Backups, Security, Settings, About, Updates, search, the
assistant, the install plan on "Windows Desktop", and close to tray and reopen (same
renderer process).

**Blocked by the findings below.** None is new in Build 219; 1 to 4 also exist in
published Build 218.

1. **The Local AnxHost Agent card acted on the selected computer.** With Anxlab
   selected, Start on the card for *this PC's* Agent was sent to Anxlab's Agent target
   and refused. The card's buttons now always act on this PC.
2. **A Helper that Setup left stopped was never offered back.** "Restore AnxHost
   Helper" looked only at whether the startup task exists. When the task was kept but
   not started again (a declined administrator prompt), it deleted Setup's marker and
   said nothing. It was also checked only when Agent Control was open. Now a stopped
   Helper counts as needing a restore, the check runs once after sign-in, and the
   button just starts the task, without an administrator prompt, when that is enough.
3. **Setup said "servers saved and stopped", and they were not saved.** Windows has no
   SIGTERM: ending the startup task ends the Agent at once, and its servers with it.
   The owner's Agent had logged 134 starts and no graceful shutdown. The Agent now
   takes a stop request through two files in its config folder
   (`src/shared/agentStopRequest.js`), stops its servers the normal way, and exits.
   Agent Control's Stop and Restart, the old-Agent repair, the task script and Setup all ask first,
   and end the task only if nobody answers. Setup reports what happened.
   An update **from** Build 218, RC5 or older still can't save servers, because the
   old Agent doesn't know the request. Setup says so before it starts.
   Setup's "administrator approval was not given" text could never appear either:
   Windows PowerShell's `Start-Process -Verb RunAs` loses error 1223.
4. **Agent Control showed the computer selected before**, and could act on it, until
   the next reply. It now shows "Checking..." at once and has no target.
5. **Zeros that nobody measured.** With this PC's Agent down, CPU read 0.0%, latency
   0 ms and uptime 0 s (`Number(null)` is 0). They read "Unavailable" now.
6. Small ones: cancelling New Folder or New File raised a warning; the install plan
   showed "0 B" for an unknown size; eight dialogs put their text under the close button; a
   page opened at the previous page's scroll position; Home said "1 active" with two
   Playit tunnels online.

**Checks.** `agent-graceful-stop-smoke` G1 to G6 (new; G1 shows that ending the Agent
loses its server's unsaved data; also run on Linux in WSL, where G6 is skipped),
`agent-control-foreign-task-stop-smoke` S5, `acceptance-fixes-ui-qa` A10 to A15,
`sharing-fixes-smoke` visual-sharing-5, `anxhost-setup-layout-ui-qa`, and two Rust unit
tests for Setup. S5, A10 to A15 and visual-sharing-5 were run against the RC5 code
and failed there.

**Not verified for real.** The new stop has run against a test Agent with a test
server, and the script's functions against a temporary config folder. The real task, Setup and
an administrator prompt have not run together with it. That needs RC6, and an update
from RC6 to something newer to see "servers saved" for real.

### Validation for RC6 (2026-12-04)

- `npm run rc:validate`: 454/454. `npm run qa:release`: 161/161. The real Local Agent
  refused 0 requests across both. `git diff --check` is clean.
- Setup: `anxhost-setup-layout-ui-qa` 40 screens, `anxhost-setup-contract-smoke` 13/13,
  `cargo test` 15/15.
- Two earlier `rc:validate` runs stopped. One was a new button attribute ending in
  `-target`, which the capability inventory reads as a tab; it was renamed. The other
  was `security-loading-state-smoke`, which runs one function on its own and needed a
  stand-in for the new sign-in check. No assertion changed.
- `acceptance-fixes-ui-qa` timed out twice in its setup, at the first page reload: once
  on this code and once on the RC5 code, each time on the first run of that code while
  the PC was busy. It has passed every run since. The cause was not found.

## RC6 (signed): run 47318827275, commit `2cd6e7d6`

The owner approved the push and RC6 on 2026-12-04. `dev` was fast-forwarded
`c9b320fd..2cd6e7d6` (4 commits: the RC5 record, the Helper stop and restore, the
acceptance fixes, docs) and built by `windows-release.yml` (workflow_dispatch; publish
skipped, nothing released). All jobs green: static validation, RC validation (454/454
on Linux), Windows (signed), Linux.

| Artifact | SHA-256 |
| --- | --- |
| `AnxOS-Control-Center-Setup-2.0-build219.exe` (441,669,824 bytes) | `526858d4be7124d3f5d42e0d9eeb48e03b1ba451b16cf456333d9b6d1e096245` |
| `AnxOS-Control-Center-2.0-build219-portable.exe` (439,921,792 bytes) | `dfb760ac8d6a9d1dd4594636d2e0af973dda5d16cd0aa28c1d593a620ee2a200` |
| `AnxOS-Control-Center-2.0-build219.deb` | `91430097e946968c3aaa0a1b781bb926b880c18e2b374d167e417bc0be34625b` |
| `AnxOS-Control-Center-2.0-build219.AppImage` | `228201030dc5e1f325eae763c5ce94b8f6b22209237ef00c37a8a5bb4282c2ec` |
| `AnxOS-Agent-2.0-build219.deb` | `7f5e947b672de3bdc582eb23356933cd451ee5ca4a4ead7e5e8a731eac381748` |
| `latest.yml` | `642c227e961e40a81ded1d4b9d6008efb96d5dec9c908772eae784605b9cbb02` |

- Setup and portable: Authenticode Valid, timestamped, `CN=Anjo ROSIMO, O=Anjo ROSIMO`,
  issuer Microsoft ID Verified CS AOC CA 04 (as RC5). The chain builds with an online
  revocation check.
- Setup is 11,928 bytes larger than RC5's. `latest.yml` matches Setup's SHA-512 and
  size; `latest-linux.yml` matches the AppImage and `.deb`. The Agent's `.sha256` file
  matches the package.
- Agent package against published Build 218 (WSL Ubuntu 24.04): as RC5, plus
  `src/shared/agentStopRequest.js`. Maintainer scripts, unit, sudoers rule,
  `agent.env.example`, launcher and Node runtime are byte-identical; nothing removed; no
  CR byte in any text file. `agent-release.json` reports `2.0-build219` from `2cd6e7d6`,
  clean tree. `verify-packaged-app.js` found no unresolved require in the desktop `.deb`.
- Downloaded to `%LOCALAPPDATA%\AnxHost-RC\build219-rc6-run47318827275`.

Acceptance should also cover: Setup's warning about servers (this PC's RC5 Helper can't
be asked to stop), Stop and Restart of the real Helper from Agent Control with the new
graceful stop, and the Restore AnxHost Helper offer.

## RC6 acceptance on the owner's PC (2026-12-04, after "confirmed")

Installed over RC5 with AnxHost Setup, in place. 704 of 704 config files were present and
none had changed (`agent-process.json` is new), server data was unchanged, the installed
program's signature is valid, the Helper task is running with no time limit and 3 restarts,
and the Agent reports `2.0-build219` with the same device ID, Agent ID and credential
fingerprint. Setup showed its new warning about servers and claimed nothing about saving
them. Nothing was installed, deployed or accepted on any computer.

**The graceful Helper stop works for real.** With Anxlab selected, Restart on the Local
AnxHost Agent card restarted this PC's Agent, and its log has the first graceful shutdown
ever recorded on this PC. Stop from Lifecycle did the same (`stopped: true`), and Start on
the card started it again with the same identity and no administrator prompt. Anxlab was not
touched.

**Also passed:** Home, My Servers, a server's Backups, the Blueprint editor and wizard up to
Deploy, Docker totals (20, 3, 78, 13), Network, Files, Terminal, Backups, Activity, Security,
Settings, search, the assistant, and close to tray and reopen (same renderer process).

**Blocked by the findings below.** 1 came from RC6's own fix and 2 is new in Build 219. The
others are older.

1. **Agent Control claimed things nobody had measured.** For several seconds after a switch of
   computer, a healthy Local Agent read "Degraded, health verification did not succeed" and
   Anxlab's CPU and RAM read "Not supported". A reply read for one computer doesn't measure the
   others. The page now says "Checking..." until a reply for this computer arrives.
2. **The Blueprint review said "Nothing is published to the internet".** Game servers and
   Docker's ports listen on every address of the computer, so on a rented server with a public
   address anyone can connect. Review and Approve now say who can connect, and that Docker's
   ports pass a Linux firewall such as ufw.
3. **Restart and Rotate Token on this PC's Agent stopped its servers without asking.** Both ask
   first now, and say so.
4. **A stopped Agent still read "Running"** for up to 12 s, then "Unknown". The last reading is
   dropped, a status reply requested before the action finished is ignored, and Task Scheduler's
   "Ready" reads as Stopped.
5. **Home suggested Install Docker** until the Docker page had been opened. It does so only
   after a check found Docker missing.
6. **Sharing said "1 active" with two tunnels online.** RC6 had fixed only Home.
7. Small ones: a raw code (`backup_age_exceeds_max_age_days`) in Backups, alerts that named a
   computer by its internal ID, and Rotate Token showing a client count as "Agent ID".

**Checks.** `acceptance-fixes-ui-qa` A16 to A19, `agent-control-foreign-task-stop-smoke` S7,
`blueprint-smoke` P1 and `sharing-fixes-smoke` visual-sharing-5. Each was run against the code
without its fix and failed there. The first version of fix 4 failed A17: the page polls every 3 s, and a reply already on its way put "Running" back. A17 now forces that case.

**Cause found for the timeout noted above.** `acceptance-fixes-ui-qa` reloaded the page during
the app's first load, which aborts it (`renderer-fail-load` code -3). It waits for the first
load now.

**Seen, not changed:** the administrator PowerShell window is visible during Setup's Helper
step (as in Build 218), the wizard focuses the first computer instead of the chosen one, and
Docker details read Health "Unavailable" for a healthy container.

**Not verified for real:** Restore AnxHost Helper, and "servers saved" with a server running or
through Setup. The update from RC6 to RC7 is the first one where Setup can ask the Helper to stop.

### Validation for RC7 (2026-12-04)

- `npm run rc:validate`: 454/454. `npm run qa:release`: 161/161 (including
  `acceptance-fixes-ui-qa` 19/19). The real Local Agent refused 0 requests across both.
  `git diff --check` is clean.
- `blueprints-ui-qa`: 20/20.
- `build215-ui-qa` (not part of either gate) could not run: it needs a Docker test container,
  and Docker wasn't running on this PC.
- Setup was not changed, so its own checks were not repeated beyond those in the gates.

## RC7 (signed): run 47389353046, commit `a1604722`

The owner approved the push and RC7 on 2026-12-04. `dev` was fast-forwarded
`2cd6e7d6..a1604722` (4 commits: the RC6 record, the two RC6 fixes, docs) and built by
`windows-release.yml` (workflow_dispatch; publish skipped, nothing released). All jobs
green: static validation, RC validation (454/454 on Linux), Windows (signed), Linux.

| Artifact | SHA-256 |
| --- | --- |
| `AnxOS-Control-Center-Setup-2.0-build219.exe` (441,670,472 bytes) | `3c69fa762a6366e2a1c514ad14382004f714facd567b2fe7c6d4af34eeecdf43` |
| `AnxOS-Control-Center-2.0-build219-portable.exe` (439,922,360 bytes) | `00aab55497856995a7f5800dd62135868a03454e74a3fbfc926d34e9b95593c1` |
| `AnxOS-Control-Center-2.0-build219.deb` | `805e2e3995e938b55a6218fd5440be74c741ba503cfd2b133ecc07dbcffeef80` |
| `AnxOS-Control-Center-2.0-build219.AppImage` | `605818e5b62ea21bbfdaac535170859e01388747840aac569f31f393024e5219` |
| `AnxOS-Agent-2.0-build219.deb` | `bcd134bd49019e08b7ed85e89ec2eb9a71a72bd859edeab350607738f1403028` |
| `latest.yml` | `e38557a3d394ed1f4464a814ac555fa9b45bfefb28b0f0467a405e14d137b8a9` |

- Setup and portable: Authenticode Valid, timestamped, `CN=Anjo ROSIMO, O=Anjo ROSIMO`,
  issuer Microsoft ID Verified CS AOC CA 04 (as RC6). The chain builds with an online
  revocation check.
- Setup is 648 bytes larger than RC6's. `latest.yml` matches Setup's SHA-512 and size;
  `latest-linux.yml` matches the AppImage and `.deb`. The Agent's `.sha256` file matches
  the package.
- Agent package against RC6's: only `agent-release.json`, `agentControlService.js` and
  `blueprintPlan.js` differ. Against published Build 218: maintainer scripts, unit, sudoers
  rule, `agent.env.example`, launcher and Node runtime are byte-identical; nothing removed;
  no CR byte in any text file. `agent-release.json` reports `2.0-build219` from `a1604722`,
  clean tree. `verify-packaged-app.js` found no unresolved require in the desktop `.deb`.
- Downloaded to `%LOCALAPPDATA%\AnxHost-RC\build219-rc7-run47389353046`.

Acceptance should also cover: Setup asking this PC's RC6 Helper to stop (the first update
that can), what Setup then says, and every RC6 finding on the real app.

## RC7 acceptance on the owner's PC (2026-12-04, after "confirmed")

Installed over RC6 with AnxHost Setup, in place. 705 of 705 config files were present; only
`alerts.json`, `telemetry.json` and `agent-process.json` had changed. Server data was
unchanged, the installed program's signature is valid, the Helper task is running with no
time limit and 3 restarts, and the Agent reports `2.0-build219` with the same device ID, Agent
ID and credential fingerprint. Nothing was installed, deployed or accepted on any computer.

**Setup asked the Helper to stop, for the first time in a real update.** It said "Stopped the
Helper (no servers were running)", and the Agent's log has the graceful shutdown, started and
completed. Setup ended with "Helper running".

**Passed:** every RC6 finding except the parts listed below; Stop, Start and Restart of the
real Helper; the Blueprint wizard up to Deploy, with who can connect; Home, My Servers, a
server's Overview, Console, Files, Backups and Settings, Add Server, Computers, Docker totals
(20, 3, 78, 13), Files, Terminal, Backups, Activity, Security, Settings, search, the assistant,
and close to tray and reopen (same renderer process).

**Blocked by the findings below.** 1 to 3 are gaps in RC7's own fixes. 4 to 6 are older.

1. **After a switch, Agent Control still showed the previous computer's Compatibility card and
   a green status dot.** RC7 cleared the fields only. Every claim goes now.
2. **After Stop ended, "Running", the heartbeat and the latency stayed for 3 to 5 s**, until
   the next reply. The page says "Checking..." as soon as the action ends.
3. **Home and Sharing still said "1 active" with two tunnels online.** RC7 fixed the count on
   the Agent, and Anxlab's Agent is Build 218. The app now counts the tunnels in the Agent's
   reply.
4. **Home's Docker tile stayed on "Switching to Anxlab..."** until the Docker page was opened,
   and Home said "0 containers running" for a computer with 20. Home reads Docker after a switch
   and when it is opened, and leaves containers out until then.
5. **My Servers greyed out Start, Refresh and Create Server for every background read**, about
   0.2 s every 5 s, and a click in that moment was lost. They stay usable. A list read before an
   action can't replace the one read after it.
6. Small ones: this PC's Agent always showed CPU "Unavailable", and a switch waited for the
   previous computer's slow reply before asking about the new one.

**Checks.** `acceptance-fixes-ui-qa` A16 and A17 (extended), A20 and A21,
`agent-control-foreign-task-stop-smoke` S8 and `public-access-smoke`. Each failed on the RC7
code. Five single-line mutations of the fixed code were run too: four failed their check, and
the fifth showed that one of the new guards was redundant, so it was removed.
`node-switch-smoke` asserts source text and was updated for the list read's new finalizer.

**Seen, not changed:** the administrator PowerShell window is visible during Setup's Helper
step, Setup's step list mixes tenses, the wizard focuses the first computer instead of the
chosen one, Docker details read Health and Restart policy "Unavailable" for a healthy
container, and Activity repeats "Anxlab health degraded".

**Not verified for real:** Restore AnxHost Helper, and "servers saved" with a server running.

### Validation for RC8 (2026-12-04)

- On `a2af6870`: `npm run rc:validate` 454/454. `npm run qa:release` 161/161 (including
  `acceptance-fixes-ui-qa` 21/21). `blueprints-ui-qa` 20/20. The real Local Agent refused 0
  requests across all three. `git diff --check` is clean.
- `build215-ui-qa` (not part of either gate) was not run: it needs a Docker test container,
  and Docker wasn't running on this PC.
- Setup was not changed, so its own checks were not repeated beyond those in the gates.

## Deferred, honestly

- Relay internet acceptance (five criteria in `SELF_HOSTED_EDGE.md`).
- Relay routes are network-wide, not filtered by the selected computer.
- Multi-computer Blueprints and keeping servers in sync with an edited
  Blueprint (Build 220 fleet work, not started).
- Release scripts and workflows move to the new Releases name at stage 2.
