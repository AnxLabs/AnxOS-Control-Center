window.ANXOS_DOWNLOAD_CONFIG = {
  brandName: "AnxHost",
  appName: "AnxOS-Control-Center",
  subtitle: "A desktop control center for Minecraft servers, modpacks, remote nodes, and automation.",
  siteUrl: "https://anxhost.anxlabs.net",
  logoPath: "/assets/anxhost-logo.png",
  latestVersion: "2.0",
  build: "218",
  buildNumber: "218",
  channel: "Private Alpha",
  releaseLabel: "Version 2.0 Build 218 Private Alpha",
  releaseDate: "November 28, 2026",
  releaseTag: "v2.0-build218",
  releaseRepository: {
    owner: "AnxLabs",
    repo: "AnxOS-Control-Center-Releases",
  },
  repositoryUrl: "https://github.com/AnxLabs/AnxOS-Control-Center-Releases",
  releaseUrl: "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build218",
  githubReleasesApiUrl: "https://api.github.com/repos/AnxLabs/AnxOS-Control-Center-Releases/releases?per_page=20",
  stableDownloadEndpoints: {
    windows: "/api/download/latest/windows",
    windowsPortable: "/api/download/latest/windows-portable",
    linuxAppImage: "/api/download/latest/linux-appimage",
    linuxDeb: "/api/download/latest/linux-deb",
  },
  releaseAssets: [
      {
          fileName: "AnxOS-Control-Center-Setup-2.0-build218.exe",
          url: "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/download/v2.0-build218/AnxOS-Control-Center-Setup-2.0-build218.exe"
      },
      {
          fileName: "AnxOS-Control-Center-2.0-build218-portable.exe",
          url: "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/download/v2.0-build218/AnxOS-Control-Center-2.0-build218-portable.exe"
      },
      {
          fileName: "AnxOS-Control-Center-2.0-build218.AppImage",
          url: "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/download/v2.0-build218/AnxOS-Control-Center-2.0-build218.AppImage"
      },
      {
          fileName: "AnxOS-Control-Center-2.0-build218.deb",
          url: "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/download/v2.0-build218/AnxOS-Control-Center-2.0-build218.deb"
      }
  ],
  releaseNotes: [
      {
          "version": "2.0",
          "build": 218,
          "channel": "Private Alpha",
          "tag": "v2.0-build218",
          "date": "November 28, 2026",
          "datetime": "2026-11-29",
          "title": "AnxHost Control Center v2.0 — Build 218",
          "summary": "Build 218 makes AnxHost simpler to understand. Updates for this app and for the Agents on your computers are now in one place and explained in plain words, important actions say exactly what they will do before you confirm them, and adding another computer is clearer. Your servers, computers, settings, backups, SSH profiles and paired phones carry over when you update.",
          "changes": [
              "**One place for updates.** Settings › Updates now tells you whether an update is available, what it changes, why to install it, whether your servers stop, whether your data is kept, how long it takes, what permission it needs and what to do if it fails. It also lists the Agent on each of your computers, with its build and whether it can be updated from here (and if not, why), and one history of app and Agent updates. Technical details are still there, folded under \"Technical details\".",
              "**Cancel a download.** A running update download shows its real progress and can be cancelled. Nothing is changed, and the partial file is removed.",
              "**Confirmations say what will happen.** Updating or restarting an Agent, stopping, updating, restoring or deleting a server, removing Docker containers and volumes, sharing a server, removing a computer and managing Phone Access now show the same short list: what happens, which computer, what permission, whether servers stop, what happens to your data and what happens if it fails. Every confirmation you had before is still there.",
              "**Add Computer explains what pairing needs.** Both computers on the same network or tailnet; the code works once and expires after 10 minutes; pairing doesn't start, stop or change any server; and if it fails, nothing is saved.",
              "**Updates stay on your channel.** A build published for another channel (for example Beta) is shown as a notice, never offered as an update. AnxHost never moves you to another channel.",
              "**Add Server shows \"AnxHost\"** as the author of AnxLabs' own templates. Searching for \"anxhost\" or \"anxos\" finds them.",
              "**A failed update could only say \"Update failed.\"** It now says what happened (for example \"The update didn't pass its safety check\" or \"AnxHost couldn't reach the update service\") and what you can do, and the exact error stays under Technical details.",
              "Updates still use AnxHost's own verified update chain. The shared AnxLabs update service (SAUS) is not used for AnxHost yet.",
              "Agent updates from this app are for Linux computers. A Windows computer's Agent updates when AnxHost is updated on that computer.",
              "The update history starts with this build for app updates.",
              "Sign-up confirmation and password-reset emails still open pages on `anxoscontrolcenter.org`.",
              "See `docs/KNOWN_LIMITATIONS.md` for the full list."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build218"
      },
      {
          "version": "2.0",
          "build": 217,
          "channel": "Private Alpha",
          "tag": "v2.0-build217",
          "date": "November 27, 2026",
          "datetime": "2026-11-28",
          "title": "AnxHost Control Center v2.0 — Build 217",
          "summary": "Build 217 is a refinement release: the app is ready sooner, uses less memory and does less work in the background, updates install without cutting anything off, the phone app is easier to tap, and the last \"AnxOS\" wording on screen now says AnxHost. Your servers, computers, settings, backups, SSH profiles and paired phones carry over when you update.",
          "changes": [
              "**Add Server search matches every word.** \"paper minecraft\" or \"valheim server\" now finds the card even when the words are in a different order on it. A one-word search works as before.",
              "**The app is ready sooner.** The startup screen now lasts at least 0.9 s instead of 4.2 s, and it no longer waits for readings that cannot arrive while the app is locked. In our measurements the main window appeared about 65% sooner (8.7 s to 3.1 s). Startup times you chose yourself in Settings are kept.",
              "**The startup sound is off for new installs.** Playing it keeps Chromium's audio service (about 84 MB) running for the whole session. Turn it on in Settings › Startup. An update keeps the setting you have now, on or off.",
              "**Installing an update closes AnxHost properly first.** Servers this app runs are stopped with their own stop command, so worlds are saved, and pending changes are written before the installer opens. Servers run by an Agent, Docker containers and your other computers keep running. Until now the installer forced the app closed. If a file transfer, a server install or another task is still running, Install asks you to wait for it, and it asks before discarding unsaved edits.",
              "**The AnxHost website is now `anxhost.anxlabs.net`.** Account pages open there and update checks read it first. `anxoscontrolcenter.org` keeps working for every installed version.",
              "**Phone Access is easier to tap.** Every button, tab and breadcrumb is at least 44 px tall, and the phone says at once when it loses its connection.",
              "**The remaining \"AnxOS\" wording on screen now says AnxHost**, in messages, dialogs, tooltips, notifications and the phone app. File, folder, package, task and service names keep \"AnxOS\" so updates stay in place.",
              "**My Servers rebuilt every row's buttons every 5 seconds**, so Start and Stop flickered and the page did extra work when nothing had changed. Rows now change only when a server does.",
              "**Home asked the Agent for AMP every 2 seconds** even when AMP was not set up on that computer. It now checks once a minute until AMP is configured, and Home makes about a quarter fewer requests while idle.",
              "**In the light theme, the health chips in Computer details** (\"Checked\", \"Issues\", \"Workspace\") were too faint to read comfortably. They now meet contrast guidelines.",
              "**Temp files from a save that was cut off** (for example by a forced close) were left in the settings folder for good. AnxHost now moves them aside at startup.",
              "**An update that was cut off before its installer opened** now shows the same guidance as an unconfirmed install, instead of looking as if it was still in progress."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build217"
      },
      {
          "version": "2.0",
          "build": 216,
          "channel": "Private Alpha",
          "tag": "v2.0-build216",
          "date": "November 27, 2026",
          "datetime": "2026-11-27",
          "title": "AnxHost Control Center v2.0 — Build 216",
          "summary": "AnxOS Control Center is now **AnxHost Control Center**. Build 216 is a new look and a new layout for everything you already use, with the same features, the same data and the same Agents. Your servers, computers, settings, backups, SSH profiles and paired phones carry over when you update.",
          "changes": [
              "**A new design throughout.** Every page uses one set of colours, type, spacing and status shapes. The title bar shows the current page, a search box, the command palette, the Assistant, a \"running\" pill for work in progress, and the selected computer's status.",
              "**A simpler sidebar.** Run (Home, My Servers, Add Server), Infrastructure (Computers, Docker, Network) and Tools (Files, Terminal, Backups), with Activity, Security and Settings at the bottom. Related pages are now tabs: Terminal has SSH and Server consoles; Activity has Notifications, Task details and Maintenance; Computers has Agent Control; Network has Sharing and Addresses. Narrow windows get an icon rail (Ctrl+B opens the full sidebar).",
              "**Light theme.** Settings › Appearance › Theme offers Dark (default), Light and System. Terminals, consoles and the code editor stay dark.",
              "**Add Server in the main window.** Marketplace and Create Server no longer open separate windows. All 50 templates have new original artwork.",
              "**Add Storage in the main window**, as a dialog.",
              "**Phone Access** uses the same design, follows your phone's light or dark setting, and has the new AnxHost icon. Phones paired with Build 215 stay paired.",
              "**A new installer, AnxHost Setup.** Its own window shows what it will do (new install, upgrade from AnxOS Control Center, update or repair), what is kept on this PC, and real progress, with no standard installer pages. It checks the install engine it carries (checksum and AnxLabs signature) before running it, and keeps the normal Windows permission prompts. Uninstall has its own window too. Silent installs (`/S`) and in-app updates work as before. On a PC without Microsoft Edge WebView2, Setup says so and continues with the standard installer.",
              "**New names.** The shortcut and uninstall entry say AnxHost Control Center; the background service is shown as \"AnxHost Helper\". The install folder, data folder and background task keep their names, so updates are in place.",
              "**Stay signed in on a trusted device.** \"Trust this device (stay signed in for 30 days)\" on the lock screen keeps the Local Owner signed in across restarts, stored only in Windows secure storage and renewed on every start. Removing the device in Security signs it out.",
              "**Automatic lock when you are away.** The app locks after 15 minutes without use by default (5, 15, 30, 60 minutes or Never in Security), and when Windows locks or sleeps. **Lock Owner Workspace** now really signs you out until you sign in again.",
              "**Phone: installed add-ons were never listed** on the Add-ons tab (since Build 211). They are now.",
              "**Phone: Check this backup** always said \"done\"; it now shows the real result (verified or failed, with the reason)."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build216"
      },
      {
          "version": "2.0",
          "build": 215,
          "channel": "Private Alpha",
          "tag": "v2.0-build215",
          "date": "November 20, 2026",
          "datetime": "2026-11-20",
          "title": "AnxOS Control Center v2.0 — Build 215",
          "summary": "Build 215 makes the servers and services you already run easier and safer to look after: one list for everything on every computer, Docker updates that keep your data, Agent updates without typing a password, and a clear answer to \"will it run on this computer?\".",
          "changes": [
              "**One list for everything.** My Servers › All computers now shows Docker services next to game servers on every paired computer: type (installed by AnxOS, Compose project or existing container), computer, status and health, ports, kept data and Compose dependencies. Start, stop and restart work across both; Open and Logs go to the Docker page on the right computer. The Docker page keeps every container tool. When this PC and a Local Agent on this PC read the same Docker, each container is listed once and names the other computer.",
              "**Docker service updates that keep your data.** Update on a service AnxOS installed downloads the newest image for the same tag and recreates the container with the same ports, settings and volumes. The old container is kept until the new one stays up, and comes back if it doesn't. AnxOS says plainly that this rolls back the image, not data changes the new version made.",
              "**Key sign-in for SSH.** On the SSH page, Set up key sign-in turns a password profile into an Ed25519 key profile: the key is created on this PC (readable only by your Windows account, optional passphrase through the Windows SSH agent), added to that account on the server over a one-time password connection to the server you already approved, and tested before it is saved. Your password profile stays as a fallback and the server's SSH settings are not changed.",
              "**Agent updates without a sudo password.** Build 215 Agents ship a small update helper that members of the new `anxos-update` group may run without a password, and nothing else: it accepts only a build number, downloads the official package itself, checks it against the release's checksums, refuses downgrades and other packages, and logs every call. Nobody is added to the group automatically.",
              "**Live update progress.** Agent updates (one computer, Update all and automatic) show each step as it runs.",
              "**\"Will it run on this computer?\"** Create Server tells you, without opening anything, whether the chosen computer is connected, runs a supported operating system, and has the memory and disk the server needs, in plain words.",
              "**SSH profiles after a locked start.** Unlocking AnxOS now reloads SSH profiles and Agent Control, so Verify Access and Update work without visiting Files first.",
              "**Agent updates no longer restart unrelated services.** On Ubuntu, `needrestart` restarted other services after the Agent package was installed; it is now suspended for the Agent install, and services that still use replaced libraries are listed for you instead. An update that would change any package other than the Agent is refused.",
              "**Stale update panel.** After an update, Agent Control no longer shows the old \"Pending\" line or \"Not connected\"; the history shows the build the Agent reports. Unsaved changes in the automatic-update settings are kept.",
              "**\"Agent 0.1.0\"** no longer appears in update steps or history; builds are shown.",
              "**The Update button** describes the update method the computer really uses (release package or runtime push).",
              "**The update confirmation** has a proper title layout and lists the computer, current and new build, method, what keeps running and what happens if it fails."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build215"
      },
      {
          "version": "2.0",
          "build": 214,
          "channel": "Private Alpha",
          "tag": "v2.0-build214",
          "date": "November 19, 2026",
          "datetime": "2026-11-19",
          "title": "AnxOS Control Center v2.0 — Build 214",
          "summary": "Build 214 makes Add a Server a real installation marketplace. Every card that says it installs was installed for real on a test PC before it shipped, and the ones that can't work yet say why instead of pretending.",
          "changes": [
              "**13 more game servers**, each installed and started for real on Windows: ARK: Survival Evolved, ARK: Survival Ascended, Space Engineers, Core Keeper, V Rising, Enshrouded, Unturned, Satisfactory, Don't Starve Together, 7 Days to Die, Garry's Mod, Project Zomboid and Factorio (Factorio on Linux). Cards name the operating systems they were tested on; untested ones say so.",
              "**Databases, apps and media as Docker services:** PostgreSQL, MariaDB, Redis, Grafana, Prometheus, Uptime Kuma, Gitea, Nextcloud, Nginx, Jellyfin (with a read-only media folder), Immich (as one Compose project), IT-Tools and Stirling PDF. Passwords are generated per install and shown once; AnxOS keeps no copy. Utilities are published on this computer only by default.",
              "**Deploy your own application:** a Java .jar, or a zipped Node.js or Python project, runs as a managed app with start, stop, logs and resource use. The archive is checked before anything is created. AnxOS does not install npm or pip packages yet: bring node_modules with a Node.js project; a Python project that lists packages is refused with a message.",
              "**Discord.js Bot** deploys your own zipped bot. Its bot token is stored encrypted by the AnxOS Agent and given to the bot as DISCORD_TOKEN when it starts; it is never saved in the bot's files or shown again.",
              "**Server secret store.** Passwords a server needs at start (Project Zomboid's administrator, a bot token) are stored encrypted by the Agent, separately from the server's settings, files and backups, and removed from its console output.",
              "**Modrinth modpacks install and run.** Every Modrinth pack failed with \"server-pack runtime could not be resolved\" since Build 193; AnxOS now installs the Minecraft and loader version the pack declares.",
              "**Minecraft servers on Windows PCs that have their own Java installed** could fail to start (\"executable is outside approved paths\"); AnxOS's bundled Java is now chosen.",
              "**Python apps on Windows** were never detected (the \"python3\" command there is the Microsoft Store shortcut).",
              "**Windows game servers started by name** (\"not found\") and **UDP-only servers stuck on Starting**, including Valheim, Palworld and V Rising, now start and report ready.",
              "**Minecraft Bedrock (Docker)** installs again; it needs the Minecraft EULA, which the wizard now asks for, and keeps its world.",
              "**Settings files are escaped:** a quote or angle bracket in a server name can no longer add settings to a game's settings file.",
              "**Docker:** busy ports are detected before anything is created, slow image downloads and container starts no longer fail as \"Agent unavailable\", and the volume list loads on computers with many containers."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build214"
      },
      {
          "version": "2.0",
          "build": 213,
          "channel": "Private Alpha",
          "tag": "v2.0-build213",
          "date": "November 17, 2026",
          "datetime": "2026-11-17",
          "title": "AnxOS Control Center v2.0 — Build 213",
          "summary": "Build 213 is about running more than one computer. You can see every computer's servers in one list, keep Agents up to date from the app, move a server between computers, and run AnxNet's relay and gateway on a server you own.",
          "changes": [
              "**All computers in My Servers.** One list of every server on every computer, with the computer each one runs on. Start, stop or restart several at once; stop and restart ask first. A computer that is offline keeps its servers listed as \"last known\".",
              "**Update Agents from the app.** Agent Control can update Linux computers whose Agent was installed from the `anxos-agent` package, one at a time or all together. Each package is checked against the release's checksums first, and if the new Agent doesn't come up, the previous one is put back. An update is refused while that computer's servers are running.",
              "**Automatic Agent updates (off by default).** Settings > Updates > Automatic Agent updates: choose which computers, which days and what time window, and whether AnxOS only tells you or installs the update. Every update is listed in its history. It never restarts an Agent while its servers are running.",
              "**Safer moves between computers.** Before a server moves, AnxOS checks that the target is online, the server is stopped, the platform matches and there is room (ports, memory, disk, size). It won't start while a check fails. The backup is verified before it is sent and checked again when it arrives. After a clean move, AnxOS offers to switch over to the new copy.",
              "**Modpack updates.** Servers installed from a Modrinth or CurseForge modpack say when a newer version of the pack exists for the same Minecraft version and loader. AnxOS tells you; it doesn't apply the update yet.",
              "**Download server files from your phone.** Phone Access can download any file in a server's folder, byte for byte.",
              "**AnxNet edge on your own server.** The AnxNet panel has **Copy edge config**, the edge checks its settings before it starts, and a step-by-step guide covers running it as a service (`docs/ANXNET_EDGE_DEPLOYMENT.md`).",
              "**A colourful Agent screen** on Linux computers without a desktop.",
              "**Cancelling a server update before SteamCMD starts now stops it.** Before, a Cancel during the pre-update backup, or while the update waited for another SteamCMD task, was acknowledged but the update could still run afterwards. With an Agent older than Build 213, the app offers Cancel only once SteamCMD is running and says why.",
              "**The phone no longer opens binary files as text.** Tapping a `.jar` or an image opened it in the editor, where saving could have damaged it.",
              "**The AnxNet edge refuses unsafe settings**, such as a public port range that includes SSH or the Agent's port, or a gateway without a public address.",
              "**The Download Manager no longer shows \"cancelled\"** for an operation it couldn't stop."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build213"
      },
      {
          "version": "2.0",
          "build": 212,
          "channel": "Private Alpha",
          "tag": "v2.0-build212",
          "date": "November 16, 2026",
          "datetime": "2026-11-16",
          "title": "AnxOS Control Center v2.0 — Build 212",
          "summary": "Build 212 is a stability and security release. It fixes 143 defects found in a full review of the app, the Agent, Sharing and AnxNet. The only additions are recovery controls for problems it now detects.",
          "changes": [
              "**Restore AnxOS Helper.** If an update could not set the Helper up again (for example, the administrator prompt was declined), the app says so and restores it with one click.",
              "**Approve a changed SSH host key** from the app instead of the connection staying blocked.",
              "**AnxNet shows when its identity is locked** (its key could not be read) instead of silently creating a new one.",
              "**Crash-loop protection** stops restarting a server that keeps crashing within ten minutes of starting, after three tries.",
              "**Servers that are running but not ready** now raise a degraded alert.",
              "**Stop on Windows** asks the server to shut down and save before forcing it.",
              "**Remote Agents can no longer be taken over from the network.** Pairing and enrollment accept only the full Agent credential, not a short fingerprint of it. A freshly paired computer is protected at once instead of after its next restart. A computer you removed can only be paired again from that computer itself.",
              "**The Agent limits what an unauthenticated caller can make it do** (request sizes are capped).",
              "**This PC's Agent credential is never sent to another computer**, and node-credential recovery can no longer save it as a remote computer's credential.",
              "**A file dropped on the window can no longer replace the app.**",
              "**An interrupted restore never leaves a server deleted.** A full restore, and the rollback after a failed one, build the restored copy beside the server and swap it in. If the Agent stops in the middle (an update, a restart, a crash), it puts the server back when it starts again. Agent shutdown also waits for a running restore.",
              "**Updating AnxOS keeps the AnxOS Helper.** If Setup cannot set it up again (for example, the administrator prompt is declined), the app offers **Restore AnxOS Helper**."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build212"
      },
      {
          "version": "2.0",
          "build": 211,
          "channel": "Private Alpha",
          "tag": "v2.0-build211",
          "date": "November 14, 2026",
          "datetime": "2026-11-14",
          "title": "AnxOS Control Center v2.0 — Build 211",
          "summary": "Build 211 is the first public build since Build 209. It adds an **optional AI assistant** (off by default) and a **signed, branded Windows installer that works with Smart App Control on**. It also includes every Build 210 improvement; Build 210 was never published.",
          "changes": [
              "**Optional AI assistant (Phase X).** An Owner can turn it on in **Settings › AI Assistant**; until then nothing about it runs.",
              "**Branded AnxLabs installer.** A dark AnxLabs installer that explains each choice, including whether to set up the background Helper. Add/Remove Programs lists the publisher as AnxLabs.",
              "**Status explanations and remembered filters.** Hover a server's status to see what it means and what to do next. The Instances status filter is remembered.",
              "**Works with Smart App Control on.** Every program file Windows checks is now signed, including the installer's own helper files and native modules. The signed release candidate installed, ran, reinstalled and uninstalled in a clean Windows with Smart App Control on, with no blocks.",
              "**Updates are checked before they open.** A downloaded update installer must carry a valid signature from the AnxOS publisher, or it is not opened. Settings › Updates shows what was verified, and why an install was refused.",
              "**Errors stay up long enough to read**, and the Docker page, installs, consoles, Instances, Dashboard and Files do much less background work.",
              "**Docker start, stop and restart from the Agent** failed because the Docker path was passed incorrectly.",
              "**Palworld cards showed \"0.0\" as the game version.**",
              "**Restoring an imported world backup could delete the whole server folder.** World restores now touch only the world folders and refuse archives that hold anything else.",
              "**New downloads may show a SmartScreen prompt** until this release builds download reputation. The installer is validly signed; choose **More info › Run anyway** only if the publisher shown is Anjo ROSIMO.",
              "**Upgrading from Build 209 with Smart App Control on** was not tested in a clean machine; fresh installs, reinstalls and uninstalls were.",
              "**AI assistant:** off by default. Player ping, server TPS and internet reachability are not measured, and it says so. It does not change ports. Sona is not available yet. Its fixes for comparing computers and matching partial computer names were verified in tests and in the app, not yet re-run against a real remote fleet."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build211"
      },
      {
          "version": "2.0",
          "build": 210,
          "channel": "Private Alpha",
          "tag": "v2.0-build210",
          "date": "November 13, 2026",
          "datetime": "2026-11-13",
          "title": "AnxOS Control Center v2.0 — Build 210",
          "summary": "Build 210 was not published on its own. Its changes ship in Build 211: status explanations, a remembered Instances filter, readable error messages, much less background work, and the Palworld version fix.",
          "changes": [
              "**Status explanations.** Hover a server's status (Running, Stopped, Setup Required, Failed and others) to see what it means and what to do next. When an action failed, the tooltip still shows that error instead.",
              "**Remembered Instances filter.** The status filter on the Instances page is kept between sessions on this computer.",
              "**Errors stay up long enough to read.** Error messages now stay about 6.5 seconds and warnings about 4.5 seconds, instead of 2.2. Hovering keeps them up, and clicking one opens it in Notifications. Other messages are unchanged and never block clicks.",
              "**Faster searching in Settings and Diagnostics.**",
              "**Less background work while you use the app.**",
              "**Clearer app description.** Installers and the Linux app menu now describe the app as managing home servers, game servers, and the computers that run them.",
              "**Palworld cards showed \"0.0\" as the game version.** Servers installed before Build 209 kept a \"0.0\" placeholder written by older version detection. \"0.0\" is no longer accepted as a version, and saved records are detected again once, so the placeholder is dropped. The Steam build number is kept.",
              "None recorded yet.",
              "**Repository validation (source, before the release candidate):** `npm run rc:validate`, 366 of 366 suites, on Windows. That run set the packaged hardware-telemetry helper aside, because the service-managed Agent test fixture counted the Agent's own temperature sampler as an unexpected launch. The fixture now lists the sampler as a background helper, so the suites pass with the helper present.",
              "**Signed CI build, upgrade and acceptance:** not yet run. Results are recorded here before publication."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build211"
      },
      {
          "version": "2.0",
          "build": 209,
          "channel": "Private Alpha",
          "tag": "v2.0-build209",
          "date": "October 31, 2026",
          "datetime": "2026-10-31",
          "title": "AnxOS Control Center v2.0 — Build 209",
          "summary": "Build 209 adds a **Sign in** button for game servers that need an account sign-in and fixes Hytale's status reporting. It also adds automatic server update checks with backups and rollback, Discord/webhook alerts, and a Mod Manager for Minecraft servers.",
          "changes": [
              "**Sign in for game servers (Hytale first).** While a running server needs an account sign-in, its instance page shows **Sign in**.",
              "**Server updates.**",
              "**Restart schedules** use a single dialog and can be edited.",
              "**Server alerts:** each node can post crashes, scheduled restarts and updates to a Discord or HTTPS webhook. The webhook URL stays on the Agent and is never shown again.",
              "**Mod Manager for Minecraft.** A **Mods** tab (**Plugins** on Paper/Purpur) searches Modrinth for the server's version and loader.",
              "**Hytale showed \"ready\" about 6 seconds early on restarts.** When it restores a saved sign-in, Hytale reports success before it opens its port. \"Ready\" now waits for the server to finish booting.",
              "**Hytale stayed \"ready\" after a console `auth logout`.** It now shows as needing sign-in again.",
              "**A sign-in code could be saved without its expiry time,** because two status updates finished out of order. They now happen in order.",
              "**Hytale showed a false \"Update available\".** Version detection read the Minecraft-style \"version\" from Hytale's logs and recorded 0.7.5 as \"1.0\". Hytale's version now comes from its own boot line, which also stays correct after Hytale updates itself. Other non-Minecraft games no longer get a Minecraft version at all. That parsing was also the source of labels like \"Minecraft 0.0 - Palworld\".",
              "**The instance header said \"Ready\" after any finished action,** including a successful Stop. It now shows the server's real state.",
              "**Agents:** update node Agents (Agent `.deb` for packaged nodes, Update Agent for desktop-installed user services). Sign-in, Hytale status, update checks and alerts run in the Agent.",
              "**Updating or restarting an Agent stops every server it runs.** Stop them first and back up worlds, then start them again afterwards."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build209"
      },
      {
          "version": "2.0",
          "build": 208,
          "channel": "Private Alpha",
          "tag": "v2.0-build208",
          "date": "October 31, 2026",
          "datetime": "2026-10-31",
          "title": "AnxOS Control Center v2.0 — Build 208",
          "summary": "Build 208 adds the official Hytale dedicated server and checks whether AI services actually work, not only whether they run. It also includes Sona as the officially supported AnxLabs AI app and keeps Palworld on the current Steam client library after updates.",
          "changes": [
              "**Hytale dedicated server (Linux nodes).** The Marketplace installs Hypixel Studios' official server.",
              "**Health vs Function in the Infrastructure Inventory (AIM-2).** A new Function column shows whether an AI service actually works, next to whether it is running. A service that hasn't been checked shows \"Not checked\" and is never green.",
              "**Sona is the officially supported AnxLabs AI app.**",
              "**Discontinued integrations.** Open WebUI, Open Terminal and ANX-CorTex no longer appear in AI service diagnostics. Nothing on your machines was removed.",
              "**Palworld kept loading an old Steam client library after updates.** Palworld's launcher copies `steamclient.so` only when the copy is missing, so updated servers kept running an outdated library.",
              "**Network inventory** now says when the netstat fallback could not read a protocol, instead of returning a silently incomplete list.",
              "**Installed Marketplace servers were labelled as Minecraft.** An installed Hytale server's card read \"Minecraft 0.7.5\". The card now names Minecraft only for Minecraft servers.",
              "**Installed servers showed as \"Available\" in the Marketplace.** When the Marketplace was the first page opened, either in its own window or after a restart, installed templates weren't recognised. The Marketplace now loads the node's servers when it opens.",
              "**Agents:** update node Agents (Agent `.deb` for packaged nodes, Update Agent for desktop-installed user services). Hytale's status and Palworld's library refresh run in the Agent.",
              "**Functional checks:** off by default. To enable one, add an approved scope to `%APPDATA%\\AnxHub\\config\\functional-probe-scopes.json`. See `docs/v2/AIM2_IMPLEMENTATION_RECORD.md`.",
              "**Repository validation:** `npm run rc:validate`, 355 of 355 suites.",
              "**Signed CI build:** Authenticode signature valid and timestamped, SHA-256 recorded, and the update manifest matches the installer."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build208"
      },
      {
          "version": "2.0",
          "build": 207,
          "channel": "Private Alpha",
          "tag": "v2.0-build207",
          "date": "October 30, 2026",
          "datetime": "2026-10-30",
          "title": "AnxOS Control Center v2.0 — Build 207",
          "summary": "Build 207 makes AnxOS behave like a proper server app across several machines.",
          "changes": [
              "nodes stay reachable through SSH tunnels and Tailscale fallbacks;",
              "every node's Agent can be started, stopped and restarted from Control Center, and only on the machine AnxOS has verified;",
              "passphrase-protected SSH keys work for background tasks through the system SSH agent;",
              "connection blips no longer flash nodes offline;",
              "Playit is set up by linking an account instead of pasting an address;",
              "the desktop app is reorganized, animated and lighter on the GPU.",
              "**Agent Start, Stop and Restart for remote Linux nodes.** Agent Control now controls remote Agents, not only this PC's.",
              "**Verify Access before Agent control.** SSH Start, Stop, Restart and Agent Update stay disabled until a read-only access check passes for the node and its SSH profile. The check signs in, confirms the machine reached is that node, finds the Agent service and checks passwordless control.",
              "**Protection against controlling the wrong machine.** Every SSH Agent action and Agent Update first confirms that the machine reached is the node: its Agent's device ID, or its hostname when the Agent is stopped. If it isn't, nothing runs.",
              "**SSH keys with passphrases for background tasks.** A key profile can use the system SSH agent (on Windows, the OpenSSH Authentication Agent; load the key once with `ssh-add`).",
              "**App-managed SSH tunnels for nodes.** A node whose Agent listens only on the node itself (for example `127.0.0.1` on a VPS) can be reached through an SSH tunnel that Control Center opens, watches and reconnects with backoff. Tunnels use key authentication and a host key you have already approved; they never prompt or accept an unknown key.",
              "**Route fallback with Tailscale suggestions.** A node can have up to four extra addresses. Control Center uses the first one whose Agent proves the paired device identity, so a different machine answering on an address is never trusted. \"Find Tailscale route\" suggests the node's tailnet address from `tailscale status` (read only)."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build207"
      },
      {
          "version": "2.0",
          "build": 206,
          "channel": "Private Alpha",
          "tag": "v2.0-build206-rc1",
          "date": "October 8, 2026",
          "datetime": "2026-10-09",
          "title": "AnxOS Control Center v2.0 — Build 206",
          "summary": "Build 206 adds **service-managed instances**: the Agent can now observe and control an existing OS service (a systemd unit) without ever owning its process. The first use is adopting a production FiveM server that already runs as `anxrp-fxserver.service`, without any risk of the Agent launching a second copy.",
          "changes": [
              "Package: `AnxOS-Agent-2.0-build206.deb`, SHA-256 `59842c83fd66d98084d991cd7d9769ef1e21f26d71dabd695049770394cb979f`, built on Linux from the LF-exact archive of `cc862de` with only `release.json` changed to build 206 in the build copy.",
              "The official Build 205 package (SHA-256 `7b9410c0433332d30ebb0d8a0b73aed36902f30063ec36d74403e20e60357acd`) is kept on that host as the rollback artifact.",
              "That host's Agent must **not** be self-updated or upgraded until an official release containing this change exists. The official Build 206 package supersedes it. It is **not** identical: it adds the service operations layer (PR #2: `serviceManagedOperations.js`, the operations routes, `safe-restart` on the lifecycle permission tier, `systemctl show --timestamp=unix`), carries official provenance, and no longer ships a stray `ssh2/lib/protocol/crypto/build/` directory that the temporary package picked up from the build host. Both share the dpkg version string `2.0-build206`, so move a host from one to the other with `dpkg -i` (a same-version reinstall); `apt` will report it as already installed. Either way only the Agent service restarts; a managed service such as FXServer is never restarted by the package.",
              "**Service-managed instances (`type: \"systemd-service\"`).** systemd stays the single owner of the process. The Agent runs only `[sudo -n] systemctl start|stop|restart <unit>` and `systemctl show`; it never spawns, signals or adopts the workload and holds no PID for it. Unreadable service state is shown as Unknown, never Stopped, and lifecycle actions refuse to act on it.",
              "**Operator-authored and allowlisted.** The record is written on disk by an operator and cannot be created or edited through the API. The unit must also be listed in `AGENT_SYSTEMD_UNIT_ALLOWLIST` in the root-owned Agent environment file, and control is limited to exact commands pinned by a sudoers drop-in. See `docs/SERVICE_MANAGED_INSTANCES.md`.",
              "**Desktop support.** Control Center shows these instances as \"systemd service\" / \"Managed by systemd\" with a notice naming the unit, a readable reason for Unknown and Failed states, and disables (with an explanation) everything the Agent refuses: console commands, force-kill, editing, renaming, duplicating, deleting, backups and scheduled restarts.",
              "**Capability report.** The Agent health response gains an additive `serviceManagedInstances` capability listing the allowed units.",
              "**Service operations layer (second Build 206 pass).** For a service-managed instance the Agent can now read, without owning anything: systemd's MainPID and uptime, AnxRP health (READY, version, boot id, sessions) from its status file, the connected player **count** from FXServer's loopback `/dynamic.json` and `/players.json` (names and identifiers are never stored or logged), the listening game ports from `/proc/net`, and an optional operator-written deployment manifest (unofficial-build flag, rollback artifact and backup status). New Agent environment variable: `AGENT_SERVICE_STATUS_ROOTS`.",
              "**Safe Restart.** One guarded action that automates the proven Phase 5 flow: verify the instance, unit and MainPID, systemd health, AnxRP READY (fresh) and 0 players, writable history; re-check players; issue **exactly one** `systemctl restart` (never retried); wait for a new MainPID, the listening ports, AnxRP READY with a **new boot id**, and a settle window with no automatic restart. Anything unknown, unreadable or ambiguous refuses or fails closed. Plain start, stop and restart are locked while it runs.",
              "**Restart history.** An append-only `service-history.jsonl` records every Safe Restart (started, then finished), every refusal and every plain start, stop and restart; interrupted operations are detected. A restart is refused if the history cannot be written.",
              "**Control Center.** A SYSTEMD MANAGED badge and operations panel (MainPID, uptime, AnxRP state and boot id, players, ports, preflight checklist, progress, result, history, unofficial-build warning, rollback artifact and backup status, read-only journal in the Console tab) and a specific reason on every disabled control.",
              "**Port-conflict check failed open.** The start preflight ignored listening sockets whose owner it could not identify (for example a server running as another user), counted a process owned by another user as dead, and swallowed errors from the check as \"no conflict\". Unknown owners and unreadable socket tables now block the start for every instance type."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build206-rc1"
      },
      {
          "version": "2.0",
          "build": 205,
          "channel": "Private Alpha",
          "tag": "v2.0-build205-rc3",
          "date": "September 26, 2026",
          "datetime": "2026-09-27",
          "title": "AnxOS Control Center v2.0 — Build 205",
          "summary": "Build 205 makes the Agent usable on a headless server and brings the same Agent runtime to every surface: the Control Center Agent Control GUI, the `anxos-agent` CLI/TUI, and the Control Center protocol/API. Pairing, identity, authentication, and lifecycle logic keep one authoritative implementation, and the safety defaults that protect a reachable Agent are unchanged.",
          "changes": [
              "**Headless Agent CLI/TUI.** A Linux server with no desktop can install the Agent and manage it from the terminal. Running `anxos-agent` opens the TUI, with subcommands for `status`, `pair`, `service status|start|stop|restart`, `logs`, `diagnostics`, `update --check`, `unpair`, `--help`, and `--version`.",
              "**Official Agent package.** `AnxOS-Agent-<version>.deb` for Debian 11+/Ubuntu 22.04+ x64 (glibc >= 2.28), installed as the `anxos-agent.service` systemd system unit, with an `AnxOS-Agent-<version>.deb.sha256` checksum file published alongside the package in `sha256sum -c` format so the download can be verified before install.",
              "**Add Computer, redesigned.** Adding a computer now offers both paths — a desktop computer or a headless server — with the instructions and pairing steps for each, instead of a single ambiguous flow.",
              "**Pairing friction.** The headless path no longer requires a source checkout or developer commands; pairing uses a one-time code from the TUI or `anxos-agent pair`, entered under Add Computer.",
              "**Honest status on headless nodes.** Status, logs, and diagnostics come from the same runtime as the desktop surfaces, so a headless Agent reports the same state the GUI would show instead of a reduced summary.",
              "**Headless pairing presentation.** The Agent CLI/TUI now shows the full pasteable pairing code — with the short `ANX-XXXX-XXXX-XXXX` kept separately as a reference code — exactly as Control Center redeems it, closing the golden-path gap where the short reference code alone was rejected as invalid.",
              "**Marketplace dependency recovery.** Structured Marketplace errors now cross the Control Center IPC bridge intact (`code`, suggestion, and `details.missingDependencies` are preserved), so the \"prepare node / missing Java\" recovery path is offered instead of dead-ending.",
              "**Minecraft defaults and honest install outcomes.** Minecraft templates now default to a Java-21-compatible version (1.21.11); Paper/Vanilla pre-flight refuses a version that needs a newer Java with a clear required-vs-available message; and an install whose started process crash-loops now fails honestly (`START_FAILED`) instead of reporting Complete.",
              "**Package upgrade applies immediately.** Upgrading the Agent `.deb` now best-effort restarts the running service (`systemctl try-restart`) so the new payload takes effect without a manual restart; fresh installs are unchanged.",
              "**Safety defaults are unchanged.** The Agent binds loopback (`127.0.0.1`) by default; enabling another computer to connect is an explicit opt-in. While a reachable Agent is not yet paired, anyone who can reach it could claim it, so pair promptly.",
              "Pairing codes are one-time and valid for 10 minutes. Full tokens never appear in the UI, logs, or diagnostics; no authentication, authorization, loopback, or redaction check was weakened in this build.",
              "Supported headless platforms: Debian 11+ and Ubuntu 22.04+ x64 with glibc >= 2.28. Other distributions and architectures are not supported."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build205-rc3"
      },
      {
          "version": "2.0",
          "build": 204,
          "channel": "Private Alpha",
          "tag": "v2.0-build204-rc4",
          "date": "September 25, 2026",
          "datetime": "2026-09-25",
          "title": "AnxOS Control Center v2.0 — Build 204",
          "summary": "Build 204 is a Private Alpha channel release focused on first-run reliability, safer networking defaults, and stronger recovery safeguards. New installs are guided from download to first server, the Agent stays local to this computer unless you opt in, and the status you see matches what the app is actually doing.",
          "changes": [
              "**First-run setup opens on a new install.** The welcome screen and the full setup wizard now appear as expected, so a fresh install is guided through choosing an owner, connecting an Agent, preparing the node, and creating a first server instead of stopping on a blank step.",
              "**The Agent is local-only by default.** The standalone Agent binds to this computer only. Connecting other machines is a deliberate opt-in with a clear startup message, and using a concrete address adds a stricter host check.",
              "**Remote and phone workflows.** Push the bundled Agent runtime to a remote node over SSH with a guard that refuses to downgrade a newer Agent, and pair a phone with a node through a QR code and a browser claim page.",
              "**Server provisioning reliability.** FiveM instances are created with the spawn resources they need, and Minecraft/SteamCMD server updates keep their integrity checks.",
              "**Clearer status everywhere.** The node health badge now matches the health card, the Agent status no longer sticks on \"Loading\", tunnel and service counters agree with the tunnel state, and the setup wizard no longer claims \"Ready\" when a node cannot be deployed.",
              "**No more dead ends.** Marketplace and Create Server explain the next step instead of stopping, and controls that have nothing to act on are visibly disabled.",
              "**Reliability under failure.** The Docker page recovers from transient failures instead of stalling, workspace refreshes only run for the page you are on, and polling pauses while the window is hidden.",
              "**Safer recovery.** Orphan backup archives are quarantined instead of deleted, irreversible migrations verify a recovery point before rewriting state, and a disposable restore drill now runs as part of the test suite.",
              "**Security hardening.** Installer archive and extraction paths are contained, requests that look like DNS-rebinding attacks are refused, remote Agent updates cannot silently downgrade, and the shipped dependency set has no known advisories.",
              "**Installer and update reliability.** The Windows packaging check now validates the real packaged contents, and the packaged Agent ships its full dependency set so the Agent starts reliably after install."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v2.0-build204-rc4"
      },
      {
          "version": "2.0",
          "build": 203,
          "channel": "Private Alpha",
          "tag": "v1.9-build203-rc2",
          "date": "September 17, 2026",
          "datetime": "2026-09-17",
          "title": "Release Notes — AnxOS Control Center v2.0 build 203",
          "summary": "Build 203 ships the V2-A Wave-1 close-out, the first V2-C and V2-D slices, and the authenticated browser management surface. It rides on top of the published Build 202 stable.",
          "changes": [
              "Shared instance identity model, authenticated agent enrollment handshake with nonce-protected start/complete/status paths, and fail-closed owner/admin/operator/viewer role enforcement.",
              "Durable per-instance job lifecycle: state machine, idempotency keys, cancellation, audit events, and restart re-observation. A keyed repeat returns the original job; destructive operations are never replayed.",
              "The agent spawn contract is now explicit: `ANXHUB_CONFIG_DIR` is the sole canonical identity source; legacy `%APPDATA%\\AnxHub` bindings auto-migrate only during an explicit enrollment handshake.",
              "A Windows/Linux support matrix documents what is tested, partial, and absent per platform.",
              "Docker engine detection with per-prerequisite diagnostics (not installed, permission denied, daemon unreachable, socket access denied).",
              "Container create/start/stop/restart/delete/pull ride the durable V2-A job store — a client restart can no longer orphan an in-flight container operation. Destructive container operations refuse idempotency keys.",
              "A dedicated smoke pins the docker route manifest, capability report, prerequisite classification, and per-platform executable resolution.",
              "Marketplace templates carry opt-in version stamps, sha256 checksums, and provenance (source) fields. Invalid metadata fails closed with distinct codes; the shipped 33-template catalog is unaffected.",
              "Instances carry managed/imported/external ownership. Silent ownership flips are refused; adoption is an explicit one-way transition that stamps `adoptedAt`.",
              "The instance detail panel surfaces ownership; imported and external services show an \"Adopt service\" action.",
              "The dashboard gains a widget row (servers, remote systems, node health, metrics freshness) with a staleness policy: when the underlying data is not current, tiles show \"Checking…\" instead of a fake zero.",
              "The agent serves a session-gated, read-only management page at `/api/v1/ui`. Sessions are short-lived (15 min), bounded (16 active), issued in exchange for the existing bearer credential or a one-time bootstrap code, and use HttpOnly + SameSite=Strict cookies scoped to the UI path."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build203-rc2"
      },
      {
          "version": "1.9",
          "build": 202,
          "channel": "Private Alpha",
          "tag": "v1.9-build202-rc1",
          "date": "September 16, 2026",
          "datetime": "2026-09-16",
          "title": "Release Notes — AnxOS Control Center v1.9 build 202",
          "summary": "Build 202 completes the UX/quality half of the original bug batch whose crash-only half shipped in Build 201. It rides on top of the published Build 201 stable.",
          "changes": [
              "A truthful Agent health `mode` derived from the configured API permissions (`read-write` / `read-only` / `no-access`) replaces the hard-coded \"read-only\" label that misreported write-enabled agents.",
              "A regression smoke locks the health-mode computation against permission shapes (`*`, wildcards, read-only, empty).",
              "A regression smoke for the node-switch reset contract (generation-keyed, unconditional cleanup).",
              "The node selector no longer sticks on \"Switching node…\" when a switch never completes: the in-progress flag now resets in an unconditional finally-style guard keyed by a switch generation.",
              "The optional AnxOS cloud device-login no longer hard-fails on machines with no default browser: the pending login is kept, `manualOpenRequired` is surfaced, and a manual open/copy-link fallback path is shown. Local control is unaffected.",
              "The versioning smoke's RC-retry provenance scenario is advanced together with each build bump so release metadata checks track the current build.",
              "Full source validation (187 suites) passes before this build is eligible for release-candidate work.",
              "Reused the disposable-sandbox in-place upgrade acceptance pattern proven in the Build 201 cycle."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build202-rc1"
      },
      {
          "version": "1.9",
          "build": 201,
          "channel": "Private Alpha",
          "tag": "v1.9-build201-rc2",
          "date": "September 16, 2026",
          "datetime": "2026-09-16",
          "title": "Release Notes — AnxOS Control Center v1.9 build 201",
          "summary": "Build 201 ships the crash-only bugfix batch on top of the Build 200 V2 reliability baseline. Scope was intentionally trimmed to stability fixes; the UX/quality follow-ups (browserless device-login fallback, truthful agent health mode label, node-switch reset) are queued for a later build.",
          "changes": [
              "An EPIPE-safe console facade centralizes best-effort logging so a closed or broken pipe cannot destabilize the app.",
              "Unreadable or corrupt instance configs now surface as an explicit `Unavailable` instance instead of being silently dropped (honest-state contract).",
              "An actionable `AGENT_AUTH_FAILED` error with Repair / Rotate Token / Pair guidance is raised when the Agent rejects the request token.",
              "Uncaught `EPIPE` from best-effort console writes can no longer crash the app when the write target's pipe is closed (IPC handlers now route logging through an EPIPE-safe console facade).",
              "An unreadable or corrupt instance config is now surfaced as an explicit `Unavailable` instance instead of being silently dropped, restoring the honest-state contract.",
              "The Agent instance-root fallback is now Windows-aware (`%LOCALAPPDATA% \\anxos\\instances`) and emits a loud diagnostic instead of silently pointing at a stray `/srv/...` path on Windows.",
              "A rejected Agent token on `/api/v1/stats` now returns an actionable `AGENT_AUTH_FAILED` error pointing to Agent Control (Repair / Rotate Token / Pair) instead of a bare unexplained `UNAUTHORIZED`.",
              "Regression smokes cover the EPIPE guard, the unavailable-config surface, and the health/instance behavior that changed.",
              "Two non-`EOL`-normalizing smokes were hardened and the dependency IPC diagnostics stub updated so the full source validation suite passes.",
              "Full source validation must pass before Build 201 is eligible for commit or release-candidate work."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build201-rc2"
      },
      {
          "version": "1.9",
          "build": 200,
          "channel": "Private Alpha",
          "tag": "v1.9-build200-rc4",
          "date": "September 15, 2026",
          "datetime": "2026-09-16",
          "title": "Release Notes — AnxOS Control Center v1.9 build 200",
          "summary": "Build 200 establishes the V2 Reliability Contract without beginning the wider V2 architecture or feature vision. Build 199 remains the immutable final V1 release.",
          "changes": [
              "A focused Build 199 instance-record fixture and deterministic schema 1 to schema 2 migration contract.",
              "Durable failed-install state for interrupted provider installations.",
              "Regression coverage for repeated lifecycle cycles, duplicate stops, already-stopped behavior, and stop timeouts.",
              "Interrupted installs are retained with actionable failure evidence instead of being silently deleted during startup recovery.",
              "Stop timeouts no longer leave instance metadata indefinitely in `Stopping`; a process proven alive remains truthfully `Running` with `INSTANCE_STOP_FAILED` details.",
              "The shutdown regression uses an already-authorized absolute executable path, proving the stop path without broadening executable restrictions.",
              "Website and updater download routing now recognize only the canonical `AnxLabs/AnxOS-Control-Center-Releases` repository and reject source, unrelated, malformed, and legacy-owner URLs.",
              "Focused migration, lifecycle, installation recovery, Marketplace retention, IPC error-contract, and authorization smokes cover the Build 200 changes.",
              "Full source validation must pass before Build 200 is eligible for commit or release-candidate work."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build200-rc4"
      },
      {
          "version": "1.9",
          "build": 199,
          "channel": "Private Alpha",
          "tag": "v1.9-build199",
          "date": "September 4, 2026",
          "datetime": "2026-09-04",
          "title": "AnxOS Control Center v1.9 — Build 199 (Final V1 Build)",
          "summary": "Final V1 Private Alpha build. Closes the remaining V1-B acceptance evidence gaps: the explicit V1 feature set with maturity labeling, the audit-trail decision record, and a live backup-to-restore round-trip drill on real hardware. Build 200 is reserved for V2 and is intentionally not created.",
          "sections": [
              {
                  "heading": "Highlights",
                  "items": [
                      "Documented the explicit V1 feature set: 20 features with Supported/Alpha-form maturity, the unsupported-in-V1 list, and five UI labeling rules for experimental and unsupported features.",
                      "Recorded the action-audit-trail decision: V1 relies on operation records, structured IPC logs, and confirmation dialogs; a tamper-evident audit store is deferred to V2 with explicit trigger conditions.",
                      "V1-B acceptance gate position upgraded to met (items 1, 4, and 5 closed with dated evidence; item 3 gained live state-contract evidence)."
                  ]
              },
              {
                  "heading": "Fixes",
                  "items": [
                      "Closed V1-B acceptance-record gaps for the feature-set/labeling matrix, audit-trail decision, and live backup-to-restore round trip.",
                      "Added the two new V1 records to the documentation index so current normative documents stay discoverable."
                  ]
              },
              {
                  "heading": "Validation",
                  "items": [
                      "Live backup-to-restore round trip executed 2026-09-04 on Better MC [FORGE] BMC4 via the packaged v1.9 build against the Anxlab agent: complete backup, restore with confirmation dialog, agent safety snapshot before restore, restart-after-restore verified. Custom-command instances correctly reject world backups with WORLD_PATH_NOT_FOUND.",
                      "qa:fast, qa:feature, rc:validate, docs:architecture:smoke, and onboarding:smoke executed for this build."
                  ]
              },
              {
                  "heading": "Known limitations",
                  "items": [
                      "V1-B item 7 (additional-tester feedback / multi-environment Beta regression) remains evidence-pending.",
                      "The code-signing certificate expired 2026-09-05 and must be renewed before the next signed release.",
                      "Custom-command instances (Terraria, Rust) have no world directory, so world-only backups are unavailable for them; full-instance backups still apply."
                  ]
              }
          ],
          "changes": [],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build199"
      },
      {
          "version": "1.9",
          "build": 198,
          "channel": "Private Alpha",
          "tag": "v1.9-build198",
          "date": "September 4, 2026",
          "datetime": "2026-09-04",
          "title": "AnxOS Control Center — Build 198",
          "summary": "Private Alpha Build 198 fixes stale instance-runtime state so a dead process no longer blocks updates or masquerades as a failure, and records the V1-A live two-instance acceptance drill.",
          "changes": [
              "Added instance runtime reconciliation: a stale persisted Running state with no live, identity-matching process now reconciles to Stopped (startable, updatable) instead of a blocking Unknown.",
              "Added stale-PID recovery: a dead PID is authoritative proof the runtime is gone; recovery lands on Stopped while STALE_PID survives as last-operation evidence.",
              "Fixed failed instance operations masquerading as live runtime state - the failure now surfaces as a Last-operation tooltip while the state pill shows the reconciled state (resolves the lingering RELOAD FAILED presentation on Palworld).",
              "SteamCMD marketplace and server-file updates now consult the reconciled runtime state, so a stale Running record no longer blocks updates with STEAMCMD_UPDATE_REQUIRES_STOPPED.",
              "Recorded the 2026-09-04 V1-A live drill: Terraria TShock and Better MC [FORGE] BMC4 started concurrently on the Anxlab Debian agent, with independent live metrics, console output, and a clean confirmed stop.",
              "Validation: qa:fast, qa:feature (19 suites including the new runtime-reconciliation smoke), full rc:validate, and the live two-instance drill on real hardware."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build198"
      },
      {
          "version": "1.9",
          "build": 196,
          "channel": "Private Alpha",
          "tag": "v1.9-build196",
          "date": "September 4, 2026",
          "datetime": "2026-09-04",
          "title": "AnxOS Control Center — Build 196",
          "summary": "Private Alpha Build 196 hardens resource-operation and instance-health lifecycles, adds four new lifecycle smoke suites, and establishes the master roadmap and B0 baseline capability matrix.",
          "changes": [
              "Added a resource operation lifecycle module with regression coverage for stable resource identity, transient operation overlays, cancellation, and stale-response protection.",
              "Added an instance metrics lifecycle module with bounded scheduling and node-scoped stale-response protection.",
              "Added an instance health summary module with health classification across reconciliation and failure evidence.",
              "Wired four new lifecycle smoke suites (resource operations, instance metrics, instance health summary, instance health state) into the feature validation tier.",
              "Added the master product roadmap and B0 baseline capability matrix with Phase 11A reconciliation outcomes, indexed in the documentation index.",
              "Fixed the node-switch Docker refresh finalizer so the in-flight flag is always released, preventing refresh deadlock after a mid-request node switch.",
              "Validation: fast tier passed, feature tier passed 17/17, full RC source validation, and packaging smoke against a freshly rebuilt signed Windows installer."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build196"
      },
      {
          "version": "1.9",
          "build": 194,
          "channel": "Private Alpha",
          "tag": "v1.9-build194",
          "date": "August 1, 2026",
          "datetime": "2026-08-01",
          "title": "Build 194 desktop reliability and server maintenance",
          "summary": "Private Alpha Build 194 adds one-click SteamCMD server updates, bundled Windows runtimes and CPU telemetry, tray behavior, responsive workflow polish, and reliable elevated Agent startup migration.",
          "changes": [
              "Added provider-driven one-click SteamCMD updates for supported game servers.",
              "Bundled Java and Embedded LibreHardwareMonitor runtime support on Windows.",
              "Separated the standard desktop UI from the elevated background Agent.",
              "Migrated legacy Agent scheduled tasks and prevented duplicate Agent startup.",
              "Improved Marketplace, Create Server, Instances, Files, Settings, backups, and responsive layouts."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build194"
      },
      {
          "version": "1.9",
          "build": 193,
          "channel": "Private Alpha",
          "tag": "v1.9-build193",
          "date": "July 29, 2026",
          "datetime": "2026-07-29",
          "title": "Build 193 Marketplace and productivity release",
          "summary": "Private Alpha release with reliable Marketplace deployments, unified server creation, synchronized operations and notifications, and dashboard productivity improvements.",
          "changes": [
              "Added dedicated Marketplace and Create Server windows backed by one deployment pipeline.",
              "Validated ATM10 and Minecraft Paper deployments through the signed packaged application.",
              "Synchronized Download Manager, notifications, dashboard totals, and instance registration.",
              "Repaired the Agent restart lifecycle and verified restart without PORT_IN_USE.",
              "SSH remains under stabilization and is deferred to a future build."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build193"
      },
      {
          "version": "1.9",
          "build": 192,
          "channel": "Private Alpha",
          "tag": "v1.9-build192",
          "date": "July 28, 2026",
          "datetime": "2026-07-28",
          "title": "Build 192 Unpublished Release Candidate",
          "summary": "Temporary signed release-candidate metadata for Build 191 upgrade acceptance. Not published.",
          "changes": [
              "Prepared signed Build 192 artifacts for in-place upgrade acceptance without publication."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build192"
      },
      {
          "version": "1.9",
          "build": 191,
          "channel": "Private Alpha",
          "tag": "v1.9-build191",
          "date": "July 28, 2026",
          "datetime": "2026-07-28",
          "title": "Build 191 secure session recovery hotfix",
          "summary": "Emergency hotfix for secure session recovery, protected-action authorization, and bounded recovery guidance after the v1.9 update.",
          "changes": [
              "Added a locked_recoverable authentication state after saved-session decrypt failure.",
              "Replaced raw secure-session errors with friendly Local Owner unlock guidance.",
              "Prevented repeated decrypt retries and duplicate blocked Operations.",
              "Preserved unreadable encrypted sessions and existing owner, node, and configuration data.",
              "Required fresh Local Owner verification before protected actions resume."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build191"
      },
      {
          "version": "1.9",
          "build": 190,
          "channel": "Private Alpha",
          "tag": "v1.9-build190",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 190 local login fix and v1.9 UI refresh",
          "summary": "Private Alpha v1.9 Build 190 fixes local security and account IPC startup, restores browser authentication, and introduces the first CasaOS/HTNetwork-inspired AnxOS interface refresh.",
          "changes": [
              "Fixed local security login IPC registration race.",
              "Registered account and local-security IPC before renderer creation or recovery.",
              "Made incomplete-instance recovery non-blocking.",
              "Fixed stale onboarding flags forcing upgraded installations back into First Launch.",
              "Restored owner, session, and node state before deciding whether setup is genuinely required.",
              "Fixed Continue in Browser to use canonical /signin/, /account/, and /activate/ URLs.",
              "Added safe external URL handling.",
              "Started the v1.9 CasaOS/HTNetwork-inspired UI refresh.",
              "Added a compact v1.9 dashboard launchpad.",
              "Refreshed the sidebar, page headers, status cards, Nodes, Instances, Public Access, and Marketplace surfaces.",
              "Preserved Marketplace, Share Server, Playit, NeoForge, Windows Agent, SFTP, and updater behavior."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.9-build190"
      },
      {
          "version": "1.8",
          "build": 189,
          "channel": "Private Alpha",
          "tag": "v1.8-build189",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 189 visible-window hotfix and Marketplace repair polish",
          "summary": "Private Alpha v1.8 Build 189 fixes persistent invisible-window launch after update or install and polishes Marketplace installed-state, repair, and update flows.",
          "changes": [
              "Fixed persistent invisible-window launch after update or install.",
              "Added stronger window show and focus recovery.",
              "Added saved-bounds rejection and safe-mode startup recovery.",
              "Added startup watchdog reset and recreate behavior.",
              "Improved second-instance window recovery.",
              "Added visible renderer failure diagnostics.",
              "Polished Marketplace installed-state handling.",
              "Added compact installed pack actions: Open, Start, Open Console, Share, and Repair Runtime.",
              "Added guarded SteamCMD update action.",
              "Added honest update states: update available, up to date, update unavailable, and stop-before-update.",
              "Made NeoForge repair discoverable from Marketplace without making reinstall the primary action."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build189"
      },
      {
          "version": "1.8",
          "build": 188,
          "channel": "Private Alpha",
          "tag": "v1.8-build188",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 188 Windows Agent MVP node support",
          "summary": "Private Alpha v1.8 Build 188 adds Windows Agent MVP node support, Windows capability reporting, and safer unsupported-state handling while preserving existing Linux node behavior.",
          "changes": [
              "Added Windows Agent MVP node support.",
              "Added Windows capability reporting from Agent health.",
              "Added Windows node badges and MVP messaging.",
              "Normalized Windows OS, hostname, version, and capability data into the node model.",
              "Improved Windows pairing and test connection compatibility.",
              "Marked Linux-only or deferred Windows features as unsupported instead of broken.",
              "Made Docker visibility conditional on Windows Agent capability reporting.",
              "Preserved existing Linux node behavior."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build188"
      },
      {
          "version": "1.8",
          "build": 187,
          "channel": "Private Alpha",
          "tag": "v1.8-build187",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 187 invisible window and SFTP modal hotfix",
          "summary": "Private Alpha v1.8 Build 187 fixes a launch/update path where the app process could run without a visible window and polishes the Add Storage SFTP modal layout.",
          "changes": [
              "Fixed app process running with no visible window after launch or update.",
              "Validated saved window bounds before restoring them on startup.",
              "Recovered from hidden, minimized, off-screen, or invalid saved window state.",
              "Restored or recreated the main window when the app is launched a second time.",
              "Added clearer renderer load and crash diagnostics for startup failures.",
              "Polished the Add Storage SFTP modal layout.",
              "Fixed SFTP modal footer buttons overlapping form fields.",
              "Improved SFTP modal scrolling, field spacing, and authentication-specific field layout."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build187"
      },
      {
          "version": "1.8",
          "build": 186,
          "channel": "Private Alpha",
          "tag": "v1.8-build186",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 186 Share Server access health and Public Access compatibility",
          "summary": "Private Alpha v1.8 Build 186 polishes Share Server access health, diagnostics, copy behavior, and invite text while improving NeoForge repair and Playit/Public Access compatibility with older or restarted Agents.",
          "changes": [
              "Added Share Server access health checks for instance state, local port listening, LAN availability, Playit service state, tunnel matching, public address availability, Tailscale availability, and last checked time.",
              "Added compact friend-can’t-join diagnostics for stopped or failed servers, non-listening ports, stopped Playit, missing or duplicate tunnel matches, disconnected nodes, and ready access.",
              "Improved Copy Access recommendation behavior so healthy Playit addresses are preferred, then Tailscale, then LAN, without copying placeholder or Checking values.",
              "Improved invite text templates for Minecraft, Palworld, generic servers, LAN-only sharing, Playit public sharing, and Tailscale access.",
              "Added compact instance access badges for local-only, Playit online, Tailscale available, no public access, port not listening, public access ready, multiple tunnels, node disconnected, stopped, and failed states.",
              "Fixed NeoForge Repair Runtime routing and Agent HTTP 404 handling so unsupported remote Agents show a clear update-required message instead of raw errors.",
              "Fixed Public Access cards getting stuck on Checking and preserved known provider/service configuration when selected Agent state is unavailable.",
              "Fixed Playit service and tunnel route mismatch behavior for older or still-running Agents by falling back to legacy Public Access provider/service data when new Playit Agent endpoints are unavailable.",
              "Disabled unsupported Playit controls until the selected Agent is updated or restarted.",
              "Prevented raw NOT_FOUND IPC errors and false empty tunnel states when Playit management endpoints are unavailable."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build186"
      },
      {
          "version": "1.8",
          "build": 185,
          "channel": "Private Alpha",
          "tag": "v1.8-build185",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 185 NeoForge repair, Public Access stability, and Share Server UX",
          "summary": "Private Alpha v1.8 Build 185 fixes remaining ATM10 and NeoForge runtime repair/start reporting, prevents Public Access from staying stuck on Checking when a node is unavailable, and adds a friend-ready Share Server flow.",
          "changes": [
              "Fixed NeoForge and ATM10 runtime readiness so valid script-launcher packs with unix_args.txt can start without server.jar.",
              "Added a bounded NeoForge runtime repair action that uses the bundled versioned server-pack installer in place while preserving world, config, mods, and backups.",
              "Fixed instance start reporting so immediate runtime failure is shown as a repairable failure instead of a successful start request.",
              "Fixed Public Access and Playit cards so disconnected or slow selected Agents resolve to clear unavailable states instead of staying on Checking.",
              "Disabled Playit Start, Stop, Restart, Logs, and tunnel refresh actions while the selected node is disconnected or unauthorized.",
              "Added Share Server and How Friends Join UX with copyable LAN, Playit, and Tailscale addresses.",
              "Added copyable invite text and game-specific friend instructions for Minecraft, Palworld, and generic servers.",
              "Matched Playit tunnels to instances by local port when safe and handled multiple matching tunnels without guessing."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build185"
      },
      {
          "version": "1.8",
          "build": 184,
          "channel": "Private Alpha",
          "tag": "v1.8-build184",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 184 Playit public access and runtime readiness fixes",
          "summary": "Private Alpha v1.8 Build 184 adds Playit service controls, logs, tunnels, and endpoint copy support in Public Access while fixing SSH shell readiness and existing ATM10/NeoForge runtime readiness detection.",
          "changes": [
              "Added Playit service controls in Public Access.",
              "Added Start, Stop, Restart, and Refresh status actions for Playit.",
              "Added Playit logs viewing inside the app.",
              "Added Playit tunnel list in Public Access.",
              "Added copy support for public tunnel endpoints.",
              "Added tunnel-to-instance matching by local port when available.",
              "Fixed SSH shell readiness so auth success is not treated as usable shell readiness too early.",
              "Improved SSH diagnostics for shell timeout, PTY, and command write states.",
              "Fixed existing ATM10 and NeoForge runtime readiness detection and migrated stale java-app/server.jar metadata when launcher files prove a NeoForge script runtime."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build184"
      },
      {
          "version": "1.8",
          "build": 183,
          "channel": "Private Alpha",
          "tag": "v1.8-build183",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 183 Marketplace, SSH, node editor, Docker, checklist, Palworld, and NeoForge polish",
          "summary": "Private Alpha v1.8 Build 183 stabilizes the Build 182 Marketplace UI, SSH input flow, node editor and Docker layouts, checklist readiness, Palworld log classification, and NeoForge runtime validation.",
          "changes": [
              "Restored compact Marketplace modpack cards with concise pack version, server-pack status, and provider/runtime badges.",
              "Cleaned the Marketplace install panel metadata layout so detailed Minecraft, runtime, provider file, and server-pack fields live in the install review.",
              "Fixed NeoForge and ATM10 runtime validation so script-launcher server packs do not require a generic server.jar.",
              "Fixed SSH connected state and input handling so commands are only sent when the shell is ready and failures are shown clearly.",
              "Improved the Edit Node modal layout, close-button placement, manual setup width, and action alignment.",
              "Improved Docker page layout and checkbox polish for denser container creation, compose, and cleanup panels.",
              "Fixed Public Access setup checklist readiness when public or private access services are already configured.",
              "Classified Palworld and Steam stderr noise as non-fatal when the server process remains healthy."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build183"
      },
      {
          "version": "1.8",
          "build": 182,
          "channel": "Private Alpha",
          "tag": "v1.8-build182",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 182 node health, SSH, setup checklist, and storage polish",
          "summary": "Private Alpha v1.8 Build 182 stabilizes post-build-181 SSH, node health, dashboard setup, and storage modal polish.",
          "changes": [
              "Added bounded SSH connection states for connecting, authenticating, waiting for shell, timed out, and failed flows with clearer retry and cancel behavior.",
              "Clarified node health diagnostics so historical sanitized log groups do not make an otherwise healthy node look degraded unless they are current and actionable.",
              "Changed unavailable CPU temperature display to friendly bounded states such as unavailable on this system, not supported by this node, or requires sensor support.",
              "Fixed Dashboard setup checklist backup detection so Backup created becomes Ready when real managed backups exist for the selected node.",
              "Polished the Edit Node modal layout, section balance, close alignment, and manual setup readability.",
              "Polished the SFTP Add Storage modal spacing, provider selection, button placement, and scroll behavior.",
              "Restored packaged desktop config asset inclusion so marketplace templates and agent examples are present in app.asar validation."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build182"
      },
      {
          "version": "1.8",
          "build": 181,
          "channel": "Private Alpha",
          "tag": "v1.8-build181",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "Build 181 packaged UI font and Marketplace display hotfix",
          "summary": "Private Alpha v1.8 Build 181 fixes packaged UI font rendering and clarifies Marketplace modpack version metadata after build 180.",
          "changes": [
              "Fixed the packaged app global font regression.",
              "Fixed splash, dashboard, sidebar, buttons, and cards font rendering so normal UI text uses the intended readable sans font.",
              "Fixed Marketplace version labels to distinguish Minecraft version from runtime, provider, and server-pack metadata.",
              "Fixed the ATM10 and CurseForge install panel display so Minecraft 1.21.1 is not shown as a generic runtime or server-pack version.",
              "Includes the previous build 180 Marketplace and runtime fixes for CurseForge and Modrinth version resolution, server-pack runtime preservation, ATM10 and NeoForge runtime repair, selected-node marketplace install smoke hardening, and Windows disk stats EPIPE handling."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build181"
      },
      {
          "version": "1.8",
          "build": 180,
          "channel": "Private Alpha",
          "tag": "v1.8-build180",
          "date": "July 27, 2026",
          "datetime": "2026-07-27",
          "title": "AnxOS Control Center — Build 180",
          "summary": "Private Alpha v1.8 Build 180 fixes marketplace modpack version resolution, server-pack runtime handling, and release smoke reliability.",
          "changes": [
              "Fixed CurseForge and Modrinth marketplace version resolution so selected versions are preserved through install planning.",
              "Preserved server-pack runtime metadata during marketplace installs instead of falling back to generic startup behavior.",
              "Repaired ATM10 and NeoForge runtime handling so server packs launch the repaired runtime path instead of installer artifacts.",
              "Hardened the selected-node marketplace install smoke coverage for remote-node install routing.",
              "Handled Windows hardware temperature EPIPE output safely during the disk stats smoke path."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.8-build180"
      },
      {
          "version": "1.7",
          "build": 160,
          "channel": "Private Alpha",
          "tag": "v1.7-build160",
          "date": "July 22, 2026",
          "datetime": "2026-07-22",
          "title": "Build 160 updater reliability maintenance release",
          "summary": "Maintenance release for GitHub prerelease updater checksum compatibility.",
          "changes": [
              "Fixed compatibility with GitHub prerelease SHA-256 digest metadata.",
              "Updater now accepts GitHub API sha256:<digest> values.",
              "Updater now fails before download when required checksum metadata is unavailable.",
              "Existing post-download and install-time SHA-256 verification remain unchanged."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build160"
      },
      {
          "version": "1.7",
          "build": 159,
          "channel": "Private Alpha",
          "tag": "v1.7-build159",
          "date": "July 22, 2026",
          "datetime": "2026-07-22",
          "title": "AnxOS Control Center — Build 159",
          "summary": "Private Alpha v1.7 Build 159 introduces a focused seven-step first-run setup guide and improves device-authorization pairing reliability.",
          "changes": [
              "Added a seven-step first-run setup guide covering sign-in, local ownership, Agent connection, node preparation, first-server creation, public access, and completion, with status markers and deep links.",
              "Device authorization polling now respects the server-provided interval and resumes after its bounded wait.",
              "Expired or consumed pairing codes are cleared so a new pairing attempt starts cleanly.",
              "Optimized website navigation, downloads, copy actions, and the /setup/ guide for mobile layouts."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build159"
      },
      {
          "version": "1.7",
          "build": 158,
          "channel": "Private Alpha",
          "tag": "v1.7-build158",
          "date": "July 21, 2026",
          "datetime": "2026-07-21",
          "title": "AnxOS Control Center — Build 158",
          "summary": "Private Alpha v1.7 Build 158 installer release with guided setup, pairing, upgrade, and repair guidance for existing installations.",
          "changes": [
              "Signed Windows installer and Linux package release with onboarding for new installations.",
              "Existing remote Agent guidance: pair the Agent and verify the selected node before managing instances.",
              "Upgrade guidance via updater metadata or the signed installer from the release page.",
              "Repair guidance via Agent Control and Dependencies for missing prerequisites."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build158"
      },
      {
          "version": "1.7",
          "build": 157,
          "channel": "Private Alpha",
          "tag": "v1.7-build157",
          "date": "July 19, 2026",
          "datetime": "2026-07-19",
          "title": "AnxOS Control Center — Build 157",
          "summary": "Latest AnxOS-Control-Center release.",
          "changes": [
              "Updated application build, website metadata, and downloadable release assets."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build157"
      },
      {
          "version": "1.7",
          "build": 155,
          "channel": "Private Alpha",
          "tag": "v1.7-build155",
          "date": "July 19, 2026",
          "datetime": "2026-07-19",
          "title": "AnxOS Control Center — Build 155",
          "summary": "Latest AnxOS-Control-Center release.",
          "changes": [
              "Updated application build, website metadata, and downloadable release assets."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build155"
      },
      {
          "version": "1.7",
          "build": 154,
          "channel": "Private Alpha",
          "tag": "v1.7-build154",
          "date": "July 19, 2026",
          "datetime": "2026-07-19",
          "title": "AnxOS Control Center — Build 154",
          "summary": "Build 154 fixes paired remote Agent status rendering.",
          "changes": [
              "Added trusted instance-scoped SteamCMD server-file updates with progress and artifact verification.",
              "Migrated supported legacy SteamCMD instances from trusted template metadata.",
              "Shows Paired instead of Waiting for Control Center after successful Agent pairing."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build154"
      },
      {
          "version": "1.7",
          "build": 152,
          "channel": "Private Alpha",
          "tag": "v1.7-build152",
          "date": "July 17, 2026",
          "datetime": "2026-07-17",
          "title": "AnxOS Control Center — Build 152",
          "summary": "Latest AnxOS-Control-Center release.",
          "changes": [
              "Updated application build, website metadata, and downloadable release assets."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build152"
      },
      {
          "version": "1.7",
          "build": 151,
          "channel": "Private Alpha",
          "tag": "v1.7-build151",
          "date": "July 17, 2026",
          "datetime": "2026-07-17",
          "title": "AnxOS Control Center — Build 151",
          "summary": "Latest AnxOS-Control-Center release.",
          "changes": [
              "Updated application build, website metadata, and downloadable release assets."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases"
      },
      {
          "version": "1.7",
          "build": 150,
          "channel": "Private Alpha",
          "tag": "v1.7-build150",
          "date": "July 14, 2026",
          "datetime": "2026-07-14",
          "title": "Build 150 Private Alpha release polish",
          "summary": "Private Alpha release candidate with startup-command safety fixes, bounded restart behavior, Public Access modal creation, and desktop/website polish.",
          "changes": [
              "Preserved shell-wrapped startup commands as structured executable arguments so Palworld keeps the full bash -lc script intact.",
              "Added bounded restart/backoff handling so immediately crashing instances stop instead of restarting every second forever.",
              "Replaced the Public Access Create Access Service browser prompt with an in-app modal that validates service name, host, port, and protocol.",
              "Polished desktop navigation, dashboard, instances, marketplace, Public Access, files, console, Docker, backups, settings, security, owner tools, node status, empty/error states, accessibility, and copy.",
              "Polished website design, navigation, home, authentication, profile, download, release notes, responsive behavior, accessibility, metadata, and production route readiness.",
              "Bumped the Electron updater package version to 1.0.52 so Private Alpha build 150 updates can be detected."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build150"
      },
      {
          "version": "1.7",
          "build": 149,
          "channel": "Private Alpha",
          "tag": "v1.7-build149",
          "date": "July 14, 2026",
          "datetime": "2026-07-14",
          "title": "Build 149 Private Alpha hotfix",
          "summary": "Private Alpha hotfix for an empty packaged Marketplace and generic CurseForge Agent diagnostics.",
          "changes": [
              "Fixed packaged Marketplace loading by injecting config/marketplace-templates.json into app.asar.",
              "Added config/agent.example.json to the same packaging verification path.",
              "Added artifact smoke assertions so Windows and Linux packages must include the Marketplace template catalog.",
              "Preserved the build 148 shared-module packaging fix.",
              "Preserved CurseForge API and CDN diagnostic results instead of collapsing them to AGENT_HTTP_ERROR.",
              "Updated CurseForge Settings feedback to distinguish Agent reachability, missing configuration, API probe failures, and CDN authentication probe failures.",
              "Bumped the Electron updater package version to 1.0.51 so Private Alpha hotfix updates can be detected."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build149"
      },
      {
          "version": "1.7",
          "build": 148,
          "channel": "Private Alpha",
          "tag": "v1.7-build148",
          "date": "July 14, 2026",
          "datetime": "2026-07-14",
          "title": "Build 148 Private Alpha hotfix",
          "summary": "Private Alpha hotfix for a packaged startup crash caused by shared desktop modules missing from app.asar.",
          "changes": [
              "Fixed a main-process startup crash where diagnostics could not load src/shared/redaction.js from the packaged app.",
              "Added explicit packaging coverage for shared desktop modules used by diagnostics, logging, and release metadata.",
              "Added artifact smoke assertions so Windows and Linux packages must include required shared modules in app.asar.",
              "Preserved the build 147 Local Agent metadata resolver fix.",
              "Bumped the Electron updater package version to 1.0.50 so Private Alpha hotfix updates can be detected."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build148"
      },
      {
          "version": "1.7",
          "build": 147,
          "channel": "Private Alpha",
          "tag": "v1.7-build147",
          "date": "July 14, 2026",
          "datetime": "2026-07-14",
          "title": "Build 147 Private Alpha hotfix",
          "summary": "Private Alpha hotfix for a packaged Windows startup crash caused by Local Agent metadata resolving from the wrong packaged path.",
          "changes": [
              "Fixed a main-process startup crash where diagnostics tried to load Local Agent package metadata from inside app.asar.",
              "Resolved bundled Local Agent version metadata from the packaged local-agent-runtime resource with a safe fallback.",
              "Kept Agent Control update and diagnostics screens working when bundled runtime metadata is unavailable.",
              "Added smoke coverage to prevent diagnostics and Agent Control from hard-loading agent/package.json from app.asar.",
              "Bumped the Electron updater package version to 1.0.49 so Private Alpha hotfix updates can be detected."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build147"
      },
      {
          "version": "1.7",
          "build": 146,
          "channel": "Private Alpha",
          "tag": "v1.7-build146",
          "date": "July 14, 2026",
          "datetime": "2026-07-14",
          "title": "AnxOS Control Center — Build 146",
          "summary": "Latest AnxOS-Control-Center release.",
          "changes": [
              "Updated application build, website metadata, and downloadable release assets."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build146"
      },
      {
          "version": "1.7",
          "build": 145,
          "channel": "Private Alpha",
          "tag": "v1.7-build145",
          "date": "July 14, 2026",
          "datetime": "2026-07-14",
          "title": "AnxOS Control Center — Build 145",
          "summary": "Latest AnxOS-Control-Center release.",
          "changes": [
              "Updated application build, website metadata, and downloadable release assets."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build145"
      },
      {
          "version": "1.7",
          "build": 144,
          "channel": "Private Alpha",
          "tag": "v1.7-build144",
          "date": "July 14, 2026",
          "datetime": "2026-07-14",
          "title": "AnxOS Control Center — Build 144",
          "summary": "Latest AnxOS-Control-Center release.",
          "changes": [
              "Updated application build, website metadata, and downloadable release assets."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases"
      },
      {
          "version": "1.7",
          "build": 143,
          "channel": "Private Alpha",
          "tag": "v1.7-build143",
          "date": "July 13, 2026",
          "datetime": "2026-07-14",
          "title": "AnxOS Control Center — Build 143",
          "summary": "This release prepares AnxOS Control Center for packaged private-alpha validation with hardened production configuration, installer artifacts, onboarding, and broad smoke coverage.",
          "changes": [
              "Generated Windows installer, Windows portable, Linux AppImage, and Debian package artifacts for build 143 validation.",
              "Added packaged build metadata with build date, commit, release channel, public release repository, supported operating systems, and update source.",
              "Fixed Files page onboarding layout and target-state regressions so Windows and Linux paths cannot mix after profile changes.",
              "Hardened packaged account and updater configuration so production builds do not use localhost account URLs or local update metadata sources.",
              "Normalized Linux package permissions so desktop entries, icons, app.asar, and unpacked resources are readable after installation.",
              "Added private-alpha installer guidance, artifact reports, and packaged application smoke validation notes."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases/tag/v1.7-build143"
      },
      {
          "version": "1.7",
          "build": 142,
          "channel": "Private Alpha",
          "tag": "v1.7-build142",
          "date": "July 13, 2026",
          "datetime": "2026-07-13",
          "title": "AnxOS Control Center — Build 142",
          "summary": "Latest AnxOS-Control-Center release.",
          "changes": [
              "Updated application build, website metadata, and downloadable release assets."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases"
      },
      {
          "version": "1.7",
          "build": 141,
          "channel": "Private Alpha",
          "tag": "v1.7-build141",
          "date": "July 11, 2026",
          "datetime": "2026-07-11",
          "title": "AnxOS Control Center — Build 141",
          "summary": "This release adds privacy-safe runtime diagnostics and complete in-app controls for local and remote AnxOS Agents.",
          "changes": [
              "Added structured, rotated, secret-redacted diagnostics for desktop, renderer, IPC, authentication, services, updater, and Agent failures.",
              "Added latest-error and runtime-state snapshots, a combined live log, sanitized exports, and authenticated owner-only remote diagnostic capture.",
              "Added an Agent Control Center with status, lifecycle, service startup, repair, safe configuration, diagnostics, log viewing, and first-run setup.",
              "Added Linux systemd user and Windows background-startup management through privileged main-process operations instead of terminal instructions.",
              "Improved the Add Storage dialog lifecycle and guarded asynchronous submissions against duplicate requests.",
              "Added regression coverage for redaction, rotation, snapshots, failure-safe logging, remote authorization, and real Agent start/restart/stop behavior."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases"
      },
      {
          "version": "1.7",
          "build": 140,
          "channel": "Private Alpha",
          "tag": "v1.7-build140",
          "date": "July 10, 2026",
          "datetime": "2026-07-10",
          "title": "AnxOS Control Center — Build 140",
          "summary": "This release restores existing local Owner credentials and adds visible website password recovery actions.",
          "changes": [
              "Restored packaged-app authentication for persisted Owner accounts created with historical local credentials.",
              "Added safe discovery and migration of Owner accounts from legacy AnxOS configuration directories.",
              "Kept local Owner verification independent from Supabase cloud account authentication.",
              "Added development-only authentication diagnostics that never log passwords, hashes, or tokens.",
              "Added standalone website password recovery pages and visible Reset Password and Change Password actions.",
              "Added regression coverage for credential verification, legacy migration, and session logout account preservation."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases"
      },
      {
          "version": "1.7",
          "build": 139,
          "channel": "Private Alpha",
          "tag": "v1.7-build139",
          "date": "July 10, 2026",
          "datetime": "2026-07-10",
          "title": "AnxOS Control Center — Build 139",
          "summary": "This release separates the desktop host, Agent nodes, and filesystem providers so Windows can reliably control local and remote machines.",
          "changes": [
              "Added stable Agent identities with duplicate-node detection and safe legacy configuration migration.",
              "Made the application host a distinct local node instead of deriving This Device from the configured Agent URL.",
              "Routed Dashboard, Monitoring, Docker, Instances, Files, SSH, Backups, Marketplace, and Security through the selected node.",
              "Separated local, Agent-native, and SFTP filesystem providers so only explicit SFTP connections create SFTP sessions.",
              "Added development routing diagnostics and regression coverage for node switching, persistence, migration, and filesystem routing."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases"
      },
      {
          "version": "1.6",
          "build": 138,
          "channel": "Private Alpha",
          "tag": "v1.6-build138",
          "date": "July 9, 2026",
          "datetime": "2026-07-09",
          "title": "AnxOS Control Center — Build 138",
          "summary": "This release fixes Marketplace modpack runtime selection and aligns Marketplace card actions like a proper storefront.",
          "changes": [
              "Added a Server Runtime selector so modpacks no longer default to Paper.",
              "Uses provider loader metadata from CurseForge and Modrinth to preselect Fabric, Forge, NeoForge, Quilt, Paper, Purpur, or Vanilla.",
              "Added Quilt server runtime install support through the official Quilt metadata and installer flow.",
              "Stopped the installer from overwriting the selected runtime during submit.",
              "Aligned Marketplace Install buttons across card rows and clamped long descriptions.",
              "Updated smoke coverage for runtime detection, no Paper preselect, provider loader metadata, and Quilt install handling."
          ],
          "url": "https://github.com/AnxLabs/AnxOS-Control-Center-Releases/releases"
      }
  ],
};
