# Renaming the Releases repository (planned for Build 219)

**Status: stage 1 built in Build 219 (not yet released); stages 0 and 2 not
started.** Nothing has been renamed or created. The owner asked on
2026-11-28 to plan renaming `AnxLabs/AnxOS-Control-Center-Releases` to
**`AnxLabs/AnxHost-Control-Center-Releases`** for Build 219. Every step that
creates, renames or publishes something needs the owner's approval when it is
reached.

## Why it needs a plan

The source repository was renamed the same day (`AnxLabs/AnxOS-Control-Center`
→ `AnxLabs/AnxHost-Control-Center`) because no shipped software uses its name.
The Releases repository is different: its name is a **frozen identifier**
(FI-UPD-03, FI-UPD-06, FI-UPD-07 in `FROZEN_IDENTIFIERS.md`). Every installed
build and every installed Agent checks for and downloads updates there. Builds
up to 218 cannot be changed, so after a rename they depend on GitHub's
redirect from the old name for as long as they are in use.

## What is already known (2026-11-28)

Probed on the renamed source repository (no release assets there):

| Request under the old name | Result |
| --- | --- |
| `api.github.com/repos/<old>/releases?per_page=1` and `/releases/latest` | 301 to `api.github.com/repositories/<id>/…` |
| `github.com/<old>/releases/latest`, `/releases/tag/<tag>` | 301 to the new name |
| `github.com/<old>/releases/download/<tag>/<file>` | **Not tested** (no assets); this is what stage 0 proves |

How installed software reacts to a redirect (read from the code):

| Client (installed today) | Uses the name for | Follows redirects |
| --- | --- | --- |
| Desktop updater (`updateManager.js`, FI-UPD-03/04) | Releases API, `releases/latest/download/update-manifest.json`, installer download | Yes: `requestText` follows 301/302/303/307/308; downloads follow up to 5 redirects; downloads are accepted from `github.com` or `*.githubusercontent.com`, not by repository path |
| Desktop Agent package updates (`packageAgentUpdateService.js`, FI-UPD-06) | `releases/download/<tag>/…` | Yes: `fetch(…, { redirect: "follow" })` |
| Agent CLI update check (`agent/src/services/agentUpdateCheck.js`) | Releases API `releases/latest` | Yes: default `fetch` |
| Linux update helper on nodes (`packaging/agent-deb/update-helper`) | `releases/download/<tag>/…` | Yes: `curl -fsSL --proto-redir https` |
| Website download service (`website/_worker.js`, `functions/_shared/release-download.mjs`, FI-UPD-07) | Releases API; asset links must start with `/<owner>/<repo>/releases/download/` | The path check **rejects** links that come back under the new name, so the website must be updated in the same change (we deploy it ourselves) |
| Help menu link (`app.js`), AnxHost Setup "release notes" link (`windows/setup/src/ui.html`) | Opens a release page in the browser | Browser follows the 301 |

Also unaffected: Authenticode, the publisher pin, SHA-256 checks, the
`releases/latest/download/…` path shape (FI-UPD-04) and asset names.

## Stage 0: prove file downloads redirect (owner approval: create and later delete a test repository)

1. Create a throwaway public repository, for example
   `AnxLabs/rename-redirect-probe-2026`, with one release containing a small
   text file and an `update-manifest.json`-shaped file.
2. Rename it (for example to `…-renamed`).
3. Under the **old** name, check: `releases/latest/download/<file>`,
   `releases/download/<tag>/<file>` (GET and a `Range` request), the releases
   API, the release assets API. Record status codes and final URLs.
4. Run the real clients against it with their repository overridden:
   the desktop updater (`ANXOS_UPDATE_REPOSITORY`), the Agent CLI check
   (`ANXOS_AGENT_UPDATE_SOURCE`) and the update helper's `curl` line.
5. Delete the test repository (owner approval), and record the results here.

**Go/no-go:** every old-name download must end at the file with HTTP 200/206.
If anything fails, stop: the Releases repository keeps its name.

### Stage 0 procedure (prepared in Build 219, not run)

`scripts/releases-rename-redirect-probe.js` does step 3. It sends only
unauthenticated GETs, records every redirect hop, and strips signed query
strings from what it prints. A dry run on 2026-12-01 against the real Releases
repository (not renamed) passed all seven checks, and the new name answered
404, as Build 219's fallback expects.

Each command below needs the owner's go-ahead when it is reached. The test
name must never be `AnxOS-Control-Center-Releases` or
`AnxHost-Control-Center-Releases`.

```powershell
gh repo create AnxLabs/rename-redirect-probe-2026 --public --add-readme --description "Disposable GitHub rename-redirect test for AnxHost Build 219. Will be deleted."
Set-Content probe.txt "anxhost rename probe"; Set-Content update-manifest.json '{"version":"0.0.1"}'
gh release create v0.0.1 probe.txt update-manifest.json --repo AnxLabs/rename-redirect-probe-2026 --title "probe" --notes "Disposable test."
node scripts/releases-rename-redirect-probe.js --old AnxLabs/rename-redirect-probe-2026 --tag v0.0.1 --file probe.txt
gh repo rename rename-redirect-probe-2026-renamed --repo AnxLabs/rename-redirect-probe-2026 --yes
node scripts/releases-rename-redirect-probe.js --old AnxLabs/rename-redirect-probe-2026 --tag v0.0.1 --file probe.txt --json
gh auth refresh -s delete_repo
gh repo delete AnxLabs/rename-redirect-probe-2026-renamed --yes
```

The first probe (before the rename) is the control; the second is the test.
Deleting needs the `delete_repo` scope, which `gh auth refresh` asks the owner
to grant in the browser.

## Stage 1: Build 219 knows both names

Primary name `AnxLabs/AnxHost-Control-Center-Releases`; legacy name kept as a
fallback, tried when the primary returns 404 (before the rename) or fails.

| Area | Files | Change |
| --- | --- | --- |
| Desktop updater | `src/services/updateManager.js`, `src/shared/releaseConfig.js`, `app.js` | Manifest, API and release-page URLs try the new name, then the old; the Help link uses the new name |
| Agent package updates | `src/services/packageAgentUpdateService.js`, `packaging/agent-deb/update-helper` | Base URL list: new, then old |
| Agent CLI | `agent/src/services/agentUpdateCheck.js` | Same fallback for `DEFAULT_SOURCE` |
| AnxHost Setup | `windows/setup/src/ui.html` | Release-notes link uses the new name |
| Website | `website/_worker.js`, `functions/_shared/release-download.mjs`, `website/functions/api/download/latest/[platform].js`, `website/release-download-service.js`, `website/config.js` (generated) | Accept assets from **both** names (exact paths, still no generic allowlist); discovery uses the new name with the old as fallback |
| Workflows | `.github/workflows/windows-release.yml`, `promote-release.yml` | `ANXOS_RELEASE_REPOSITORY` and pointers move to the new name **only at stage 2**; until then they keep publishing to the old name |
| Release scripts | `scripts/write-update-manifest.js`, `sync-website-release.js`, `release-docs.js` inputs, `website-launch-check.js`, `verify-website-config-vs-stable.js` | Name from one shared constant, both names accepted by checks |
| Frozen identifiers | `docs/anxhost/FROZEN_IDENTIFIERS.md`, `scripts/frozen-identifiers-smoke.js` | FI-UPD-03/06/07 record the new primary and the legacy fallback, and why |
| Tests (fail first on the old code) | `versioning`, `release-promotion`, `website-download*`, `agent-update-ux`, `packaging-artifact`, `frozen-identifiers` smokes | New name first; 404 on the new name falls back to the old; both names accepted by the website; a third name refused |

Generated website pages and release notes (`website/*.html`,
`release-notes.json`, `config.js`) are regenerated by the release scripts, not
edited by hand. Historical handoffs keep the old name as written.

Build 219 is released as usual (signed RC, acceptance with `confirmed`, then
`🚀 publish`). Before the rename, Build 219 clients make one extra request
(404 on the new name, then the old one); the hourly check stays far below
GitHub's unauthenticated limit of 60 requests an hour.

### What Build 219 actually did (2026-12-01)

One rule for every client, in `src/shared/releaseRepository.js`: the new name
first; the legacy name only after **404 or no answer** (DNS, refused, reset,
timeout). Any other answer (401, 403, 5xx, a manifest or SHA256SUMS that fails
validation) is final for that source and is never retried under the other
name. Signature, publisher pin and SHA-256 checks run on whatever was
downloaded, whichever name served it. An explicit override
(`ANXOS_UPDATE_REPOSITORY`, `ANXOS_AGENT_UPDATE_SOURCE`, a `releaseBaseUrl`,
`RELEASE_BASE_URL` in `/etc/anxos-agent/update-helper.conf`) is the only
source tried.

| Client | Change |
| --- | --- |
| Desktop updater | Manifest, Releases API and latest-release API each try new, then legacy |
| Desktop Agent package update | SHA256SUMS new, then legacy; the package URL uses the name that served SHA256SUMS |
| Agent CLI check | `DEFAULT_SOURCES` new, then legacy |
| Linux update helper | `RELEASE_BASE_URLS` new, then legacy; the HTTP status curl reports decides (404 or 000 moves on) |
| Website (worker, Pages Function, download page) | Accepts configuration and asset links under **either exact name**; a third name is refused |

Deviations from the table above, on purpose:

- **Browser links stay on the legacy name** (Help link, release pages from the
  updater, AnxHost Setup's link). The new name answers 404 until the rename,
  and GitHub redirects the old name afterwards.
- **Website discovery stays on the configured name** (legacy by default).
  Trying the new name first would spend an extra unauthenticated GitHub API
  request on every uncached download before the rename, and a rate-limit 403
  is final. At stage 2 the owner sets `ANXOS_RELEASE_REPOSITORY` (or
  regenerates `config.js`) to the new name; no code change is needed.
- **Publishing is unchanged until stage 2**: workflows,
  `src/shared/releaseConfig.js` (`releaseRepository` in build metadata),
  `write-update-manifest.js`, `sync-website-release.js`,
  `verify-website-config-vs-stable.js` and `website-launch-check.js` still
  name the legacy repository, because releases are published there until it
  is renamed. They move in the stage 2 change.
- Installed Agents up to Build 218 keep their own update helper, which knows
  only the legacy name; after the rename they depend on GitHub's redirect, as
  stage 0 must prove.

Frozen identifiers: FI-UPD-03 and FI-UPD-06 now point at the legacy constant;
FI-UPD-13 (new name), FI-UPD-14 (helper) and FI-UPD-15 (Agent CLI) were added.
Regression: `scripts/release-repository-fallback-smoke.js` F1–F6 (each client
fails it on the Build 218 code).

## Stage 2: rename (owner approval, after Build 219 has been out for a while)

When: once most installs run Build 219 or later. There is no telemetry; use
the GitHub download counts of the 219 assets against earlier builds, and wait
at least two weeks after publication. The owner decides.

1. Confirm `AnxLabs/AnxHost-Control-Center-Releases` does not exist.
2. Rename with `gh repo rename`; check the repository id and the releases;
   check that `ANXOS_RELEASE_REPO_TOKEN` still has access (a fine-grained
   token's repository selection is expected to follow the repository, not
   its name; not yet verified, so confirm with a harmless authenticated call
   before any publish); and check that the old-name URLs from stage 0 still
   redirect.
3. Same day: switch `ANXOS_RELEASE_REPOSITORY` in both workflows to the new
   name, regenerate and deploy the website (guarded Pages deploy), update the
   Releases README and AnxLabs.net links.
4. Verify: `website-launch-check --stage=switched`, the download API on both
   hosts, a Build 218 install's update check (old name via redirect) and a
   Build 219 install's (new name), and a Linux Agent package fetch.

Rollback: rename the repository back (GitHub allows it) and redeploy the
previous website; Build 219 clients keep working because they still know the
old name.

## Permanent rules after the rename

- **Never create a repository named `AnxOS-Control-Center-Releases` under
  AnxLabs** (or transfer one there): GitHub drops the redirect, and every
  install older than Build 219 and every older Agent stops receiving updates.
- Keep the legacy fallback in clients for as long as builds older than 219
  are supported.

## Approvals needed, in order

1. Stage 0: create the test repository; later delete it.
2. Stage 1: the Build 219 changes go through the normal ADP gates.
3. Stage 2: the rename itself, its timing, and the website deploy.
