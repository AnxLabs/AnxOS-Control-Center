# AnxHost Control Center v2.0 — Build 219

Build 219 makes your infrastructure reusable. A Blueprint describes a whole setup (which servers, on which ports, in which order, with backups) so you can deploy it again on any of your computers in a few clicks. Your servers, computers, settings, backups, SSH profiles and paired phones carry over when you update.

**Before you update from Build 218 or older:** if this PC runs servers, stop them in My Servers first. The older version can't save them when Setup closes it. Updates from Build 219 on do this for you.

## Added

- **Blueprints.** A new Blueprints page under Run. Start from an example (Minecraft community server, Valheim with nightly backups, a monitoring stack, a website with uptime monitoring), build your own, or save servers you already have as a Blueprint. Blueprints can be edited, duplicated, renamed, exported and imported.
- **Deploy a Blueprint step by step.** Choose a computer, review what AnxHost found there (free memory and disk, ports in use, Docker, existing servers), see who could connect to the servers, type any passwords they need, accept the Minecraft EULA if asked, and approve. Servers install one at a time in the right order, with their backup schedules.
- **Recovery that tells the truth.** If one server fails, the others stay installed and the ones that depend on it are skipped; Retry installs only what's missing. Cancel stops at the next safe point. Removing a deployment keeps its servers unless you choose otherwise and confirm twice. Generated passwords are shown once and never saved to a file.
- **AnxHost Relay (Experimental).** Network › Sharing now shows the state of a public gateway you run yourself on AnxNet, and the address of each server shared through it. It is off until you set one up; AnxHost doesn't host, rent or pay for a gateway. See `docs/anxhost/SELF_HOSTED_EDGE.md`.

## Changed

- **Each sharing provider shows its own address.** Selecting AnxHost Relay or another provider never shows a Playit address any more.
- **Ready for the Releases repository's new name.** Updates for this app and for your Agents look for releases under `AnxHost-Control-Center-Releases` first and under the current name otherwise. Nothing changes for you today; the repository itself hasn't been renamed.

## Fixed

- **The Sharing page could show Playit's address for AnxHost Relay** (Build 218 and earlier).
- **Stopping the AnxHost Helper on Windows ended its servers without saving.** Stop and Restart in Agent Control, and AnxHost Setup, now ask the Helper to stop its servers properly first. Setup tells you when an older Helper can't.
- **Restore AnxHost Helper wasn't offered** when Setup had left the Helper stopped. It is offered after you sign in, and only asks for administrator approval if Windows needs it.
- **Agent Control mixed up computers.** The Local AnxHost Agent card acts on this PC, whichever computer is selected, and switching computers no longer shows the previous one's details. A value nobody measured reads "Unavailable", not 0. A stopped Agent no longer reads "Running" for a few more seconds.
- **Restart and Rotate Token for this PC's Agent ask first**, because both stop the servers it runs.
- **The sidebar could overflow a short window** now that it has one more entry.
- **Docker's Stopped, Images and Volumes totals** always showed "—" for computers connected through their Agent. They show the real numbers, and "—" only when a total couldn't be read.
- **View Install Plan couldn't show free disk space** for the AnxHost app's own entry ("Windows Desktop") when no Local Agent was running. It reads this PC's disk now.
- **The Stream and Lines menus on a server's Console tab** dimmed and were disabled for a moment every two seconds, each time the log refreshed. They stay usable now.
- **Selecting text in a window and letting go outside it** closed the window and lost what you had typed. Only a click on the background closes it now.
- **Smaller fixes.** Cancelling New Folder or New File no longer shows a warning. Dialog text stays clear of the close button. Pages open at the top. Home and Sharing count every Playit tunnel. Home shows the selected computer's containers without opening Docker first. Start, Refresh and Create Server in My Servers no longer flicker while the list updates. This PC's Agent shows its CPU use. Home suggests installing Docker only when it's missing. Alerts name your computers, and backup retention is explained in words. An install plan says "size unknown" instead of "0 B".

## Security

- A Blueprint can only choose reviewed Marketplace templates by name. It can't carry a command, script, download link, path or password, and an unknown field refuses the whole file.
- The approvals are checked again before anything installs, not only on screen.
- An update source that refuses a request, or a download that fails its checks, is never retried under the other repository name.
- AnxHost Relay can't make a management port (SSH, the Agent, Docker, remote desktop) public.

## Known limitations

- A Blueprint deploys to one computer at a time, and that computer needs an Agent. To use the PC that runs AnxHost, set up its Local Agent in Agent Control.
- AnxHost Relay is Experimental and hasn't been tested on the internet yet; public game traffic uses the game's own protocol, which usually isn't encrypted.
- Docker-based Blueprints need Docker already installed on the computer.
- Sign-up confirmation and password-reset emails still open pages on `anxoscontrolcenter.org`.
- See `docs/KNOWN_LIMITATIONS.md` for the full list.

## QA

- New regression checks cover the Blueprint format, planning, library and deployment (including partial success, cancel and recovery after a crash), the Blueprints page in the real app, AnxHost Relay states and provider attribution, and update and download fallback across both repository names.
- Every mapped feature is still in the capability inventory and mapped to the UI (1,607 rows).
