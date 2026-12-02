# Build 219-D: infrastructure readiness (read-only)

Checked on 2026-12-01 from the owner's desktop. Nothing was changed on any
machine: no sudo, no service restarts, no package installs, no tunnel opened,
no firewall or DNS change. Commands were status reads over the existing SSH
aliases (`systemctl is-active/show`, `dpkg-query`, `df`, `free`, `ss -ltn`,
`docker ps` where permitted, `curl` of the Agent's public `/api/v1/health` on
loopback, with credential fields redacted).

| Computer | OS | Agent | State | Notes |
| --- | --- | --- | --- | --- |
| Desktop (Windows) | Windows 11 Pro 10.0.26300 | Local Agent `2.0-build218` | Running | Installed app reports product version 2.0.0.0. The hand-started tunnel to the VPS Agent is **down**, so the app shows the VPS offline until it is reopened (known: not persistent) |
| Anxlab (Node 00) | Debian 13 (trixie), amd64 | `.deb` `2.0-build218`, system unit | Active since 2026-11-29, 0 restarts | Update helper present. No server processes under the Agent's cgroup. 20 of 23 Docker containers running. 186 GB free of 452 GB; 9.3 GiB of 15 GiB RAM available. No failed units, no reboot pending; 367 package upgrades available (not applied) |
| VPS (Cloud 01, OVH) | Debian 13 (trixie), amd64 | `.deb` `2.0-build218`, system unit | Active since 2026-11-29, 0 restarts | Update helper present. Agent on loopback only, reached by SSH tunnel. `debian` is not in the `docker` group, so containers were not listed. The separate FiveM unit (`anxrp-fxserver`) was not running at the time of the check. 72 GB free of 99 GB. **Reboot required** flag is set (kernel update pending; not acted on); 1 package upgrade available |
| Node 01 | Unknown | Unknown | Not configured | No node entry in the desktop app and no SSH alias on this desktop. Its OS is not assumed. Adding it is the 218-H flow (`node01-readiness-smoke`), with the owner |

## What this means for Build 219

- **Blueprints**: deployment targets are the computers above. A Docker-based
  Blueprint on the VPS would need the Agent's user to reach Docker; on the
  Windows desktop the QA Agent reports `DOCKER_MISSING`, which the planner
  shows as a blocker (expected, not a defect).
- **AnxHost Relay**: no AnxNet gateway service runs on Anxlab or the VPS (no
  edge unit among their services). The Relay stays Experimental; deploying
  a gateway on the VPS needs the owner's approval (firewall ports, a service
  unit), per `SELF_HOSTED_EDGE.md`.
- **Releases rename**: the installed Agents (218) carry the update helper that
  knows only the legacy Releases name. After the stage 2 rename they rely on
  GitHub's redirect until they are updated to 219 or later.
- **Upgrading Agents to 219** (after publication) follows the 2026-10-30
  lesson: list servers each Agent supervises, back up and stop them first.
  Anxlab still has a password-only AnxOS SSH profile, so its in-app update
  stays disabled and the owner runs the install with sudo.

## Owner follow-ups (not done; each needs the owner)

1. Reopen the VPS tunnel when the app should see the VPS.
2. Decide when to reboot the VPS for its pending kernel update (it hosts
   FiveM; check the unit first).
3. Review Anxlab's 367 pending package upgrades on its own schedule.
4. Bring Node 01 online and add it with a pairing code when it is ready.
