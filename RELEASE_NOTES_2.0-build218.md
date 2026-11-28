# AnxHost Control Center v2.0 — Build 218

Build 218 makes AnxHost simpler to understand. Updates for this app and for the Agents on your computers are now in one place and explained in plain words, important actions say exactly what they will do before you confirm them, and adding another computer is clearer. Your servers, computers, settings, backups, SSH profiles and paired phones carry over when you update.

## Added

- **One place for updates.** Settings › Updates now tells you whether an update is available, what it changes, why to install it, whether your servers stop, whether your data is kept, how long it takes, what permission it needs and what to do if it fails. It also lists the Agent on each of your computers, with its build and whether it can be updated from here (and if not, why), and one history of app and Agent updates. Technical details are still there, folded under "Technical details".
- **Cancel a download.** A running update download shows its real progress and can be cancelled. Nothing is changed, and the partial file is removed.
- **Confirmations say what will happen.** Updating or restarting an Agent, stopping, updating, restoring or deleting a server, removing Docker containers and volumes, sharing a server, removing a computer and managing Phone Access now show the same short list: what happens, which computer, what permission, whether servers stop, what happens to your data and what happens if it fails. Every confirmation you had before is still there.
- **Add Computer explains what pairing needs.** Both computers on the same network or tailnet; the code works once and expires after 10 minutes; pairing doesn't start, stop or change any server; and if it fails, nothing is saved.

## Changed

- **Updates stay on your channel.** A build published for another channel (for example Beta) is shown as a notice, never offered as an update. AnxHost never moves you to another channel.
- **Add Server shows "AnxHost"** as the author of AnxLabs' own templates. Searching for "anxhost" or "anxos" finds them.

## Fixed

- **A failed update could only say "Update failed."** It now says what happened (for example "The update didn't pass its safety check" or "AnxHost couldn't reach the update service") and what you can do, and the exact error stays under Technical details.

## Known limitations

- Updates still use AnxHost's own verified update chain. The shared AnxLabs update service (SAUS) is not used for AnxHost yet.
- Agent updates from this app are for Linux computers. A Windows computer's Agent updates when AnxHost is updated on that computer.
- The update history starts with this build for app updates.
- Sign-up confirmation and password-reset emails still open pages on `anxoscontrolcenter.org`.
- See `docs/KNOWN_LIMITATIONS.md` for the full list.

## QA

- New regression checks cover update channels, wrong platforms and architectures, download cancel, corrupted downloads, the update history, the plain-words update model, the Settings › Updates page in the real app (dark and light themes), confirmation details, template authors and adding a second and third computer with two real test Agents.
- Every mapped feature is still in the capability inventory and still mapped to the UI (1,580 rows).
