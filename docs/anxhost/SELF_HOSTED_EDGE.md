# AnxHost Relay: a self-hosted public gateway (Experimental)

Build 219. AnxHost Relay is the Sharing page's name for the **AnxNet public
gateway** that already exists (`src/anxnet/edge.js`, Build 213). It is not
a new backend, and AnxHost doesn't host, rent or pay for one. You run it on a
machine you control that the internet can reach, usually a small VPS.

How to install and run it is in
[ANXNET_EDGE_DEPLOYMENT.md](../ANXNET_EDGE_DEPLOYMENT.md). This page covers
what the Relay adds on top of that, and what it does and doesn't promise.

## Status

| What | State |
| --- | --- |
| Shown on Network › Sharing | Yes, as **AnxHost Relay — Experimental** |
| Selected or used automatically | Never. Existing users keep their provider; automatic exposure planning treats the Relay as unavailable (`exposureRequirementsPolicy`) |
| Publishing a server | Only from a server's Share dialog: Share with AnxNet › **Anyone can join** |
| Tested on loopback | `anxnet-edge-deploy-smoke` (TCP and UDP through the gateway, ports closed on stop), `anxnet-smoke` X1–X13 (grants, management ports, limits), `relay-provider-smoke` R1–R9 (states and attribution) |
| Tested on the internet | **Not done.** It needs a public server and open ports, which need the owner's approval |

## What the Sharing page shows

The Relay entry reads the desktop's own AnxNet status. Nothing is guessed:

| AnxNet state | Relay shows |
| --- | --- |
| AnxNet not running | Setup required |
| No network | Setup required: create or join a network |
| Network with no gateway | No gateway: add one you run yourself |
| Gateway saved, link down | Gateway unreachable, with the link's own error |
| Gateway saved, nothing shared yet | Gateway idle |
| Gateway connected | Gateway connected, or "N shared" |

Each route the gateway has **confirmed** is listed as a Relay service with
the gateway's `host:port`. A saved share the gateway hasn't confirmed reads
"Reopening" and has no address.

Before Build 219 the Sharing page showed the first service of the snapshot
for every provider, so a Playit address appeared under "AnxHost Relay". A
service now belongs to a provider only by its `providerId`, and Playit's
fallbacks apply only to Playit (`src/shared/publicAccessAttribution.js`).

## Private AnxNet vs public sharing

- **Private (AnxNet members):** devices in your network reach each other
  directly or through your relay. Member traffic is TLS 1.3 end to end with
  pinned fingerprints; a relay only passes on bytes it can't read.
- **Public (Anyone can join):** players with a normal game client connect to
  the gateway's public port. **That leg uses the game's own protocol, which
  usually isn't encrypted.** The gateway then forwards to your server over
  AnxNet's encrypted link. Don't describe a public game as end-to-end
  encrypted unless the game itself encrypts.

## When a self-hosted gateway helps

- **CGNAT or no public IPv4 at home.** Port forwarding can't work, because the
  router doesn't own a public address. Check: if the router's WAN address is
  in `100.64.0.0/10` or a private range, or differs from what a "what is my
  IP" site shows, you are behind CGNAT. A gateway on a VPS gives the server
  a public address without touching the home router.
- **A router you can't configure** (shared housing, student networks).
- **Hiding your home IP** from players: they only see the gateway's address.

It doesn't help when the home connection's **upload** is the bottleneck.
Every player's traffic still comes from your server through your upload.

## Upload and bandwidth

Rough community estimates, not measured by AnxHost, to compare against your
connection's upload speed:

| Game | Per player, rough |
| --- | --- |
| Minecraft Java | 0.1–0.5 Mbit/s |
| Valheim | 0.1–0.3 Mbit/s |
| Voice or video | Much more; not a gateway use case |

The traffic crosses the VPS twice (in and out) and counts against its
transfer allowance. The gateway's own limits (defaults, set in `edge.json`):
8 routes per network, 64 connections and 256 UDP flows per route, 8 MiB/s
per route.

## Security

- Each route needs a grant signed by the network owner for this gateway's
  fingerprint, device and service. It expires after 7 days and is renewed
  while the share stays on.
- The gateway refuses ranges that include management ports (SSH 22, the
  Agent 47131 and 6566, Docker, RDP, VNC, WinRM, Phone Access 47800) and
  ports below 1024. This feature can never make a management port public.
- The Sharing page never shows grants, keys or fingerprints; they stay in
  AnxNet (R9).
- AnxHost changes no firewall and no DNS. Opening the gateway's ports on the
  VPS is your step, listed by `--check`.

## Leaving Experimental

The Relay stays Experimental until all of these are done and recorded:

1. A gateway on a real public server, deployed with the owner's approval.
2. A Minecraft (TCP) and a Valheim (UDP) server shared from behind a home
   router, joined by a player outside the network.
3. Stopping the share, and stopping the edge, close the public ports
   (checked from outside).
4. A management port in the range refused on the real server.
5. A one-week run with grant renewal and a gateway restart.
