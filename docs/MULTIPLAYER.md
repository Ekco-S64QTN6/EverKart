# Multiplayer

Two ways to race other people, both in the game:

- **Split screen** on one machine: two to four players, each with a controller or half a keyboard.
- **Online**: one player hosts a room, up to seven friends join it, and the race runs between their
  machines. No server ever runs a race, and nothing costs anything to run.

This document says how both work, why they work that way, and what is left to do. The work is
tracked in ROADMAP.md (P7).

---

## 1. What both stand on

| Piece | Where | What it does |
|---|---|---|
| **Seats** | `game/src/input.js` | a seat reads one player's controls: a controller, all of the keyboard or half of it |
| **Views** | `game/src/view.js`, `camera.js`, `hud.js` | each player on this machine has a part of the screen, a chase camera and a HUD (laps, spell, place, map, messages) |
| **The race** | `game/src/sim.js` | karts, drivers, laps, rescues and spells, in fixed steps of a sixtieth of a second whatever the screen's rate; drawing falls in between |
| **One seed per race** | `game/src/rng.js` | the rivals, how they drive, the weather, the raid beside the road: the same seed builds the same race on every machine |
| **The stage** | `game/src/stage.js` | a zone with its road, people, sky, weather and music: kept for a restart, given back to the graphics card when the race is over |
| **The session** | `game/src/session.js` | a race from the grid to the results. It starts, restarts and ends without the page being reloaded, so controllers and connections live on |

`game/tools/session_check.mjs` plays the whole of it with two pretend controllers, then starts and
ends races over and over and checks that nothing piles up.

---

## 2. Split screen

**Joining.** Main menu → Split Screen: whoever presses A joins, in that order; the keyboard joins
with Space or Enter, and a second player can take its other half. Each player then picks a racer with their own controls; player 1 picks the class and the track.

**The screen.** Two players: one view above the other, with a longer lens (a half screen is wide and
low). Three or four: quarters. The intro plays once over the whole screen - any player can skip
it - and then the screen splits and each camera drops in behind its kart.

**The race.** Players start at the back of the grid. The computer's racers measure their catching up
against the leading player. Each player has their own lap times, spells, messages, warnings and
rumble. Any player can pause for everyone; a controller that is unplugged pauses the race and says so.

**Sound.** The music plays once; a sound in the world is heard from the nearest player's camera.

---

## 3. Online

### Who runs the race

| Approach | Verdict |
|---|---|
| A game server that simulates every race | **No.** A race needs the zone's walls and floor, which each player builds from their own EverQuest files. A server would have to hold EverQuest data, which this project never hosts - and would cost money for every race. |
| Lockstep / rollback | **No.** Every machine's simulation would have to match bit for bit, or eight karts be simulated again against the zone at every correction. |
| Everyone connected to everyone | 28 connections for eight players, and every one that fails breaks the race. |
| **Everyone connected to the host** | **Chosen.** Every machine runs the whole race, but decides only for its own karts. |

### Who decides what (`game/src/net/netrace.js`)

- **Your kart: your machine.** It drives exactly as in a single race, with no wait for the network.
  Its state goes out 30 times a second: 36 bytes of position, speed, heading, drift, turbo, spell
  effects, lap.
- **The other karts** are drawn from their last state, carried on for as long as it is old (half a
  second at most). When the next one disagrees, the difference is worn off over a few frames; only a
  kart more than 18 units off is put straight. When karts touch, each machine moves only its own,
  by both karts' weights: every machine works each kart's kind out from its racer's code
  (`game/src/racers.js`), so it never goes over the network.
- **The computer's racers** are driven by the host's machine.
- **Spell gems:** the host rolls the spell when a kart drives through one, and tells everyone.
- **Spells:** the caster's machine says what was cast, from where and at whom; every machine plays
  it. Whether a spell **hits** is decided by the machine of the kart it would hit: what you see is
  what hits you. The host lets a spell through only from a player it gave that spell to.
- **Finishing:** every machine times its own karts on the shared clock, so a slow moment on the
  network never costs a place.
- **The clock:** each machine learns the host's clock from the quickest of its last pings. The host
  waits until everyone has loaded (90 seconds at most), then names the moment of GO.
- **No pause.** Start opens the menu over a race that goes on.
- **A player who leaves:** the host's machine drives their kart on. If the host leaves, the race
  ends for everyone, back at their menus.

### The connection (`game/src/net/link.js`)

WebRTC data channels, which are part of the app already: encrypted, straight from machine to machine.
One channel keeps events in order and never loses one; the other carries kart states, where a late
one is worth nothing. The host of a race of eight
players sends about 65 KB/s of kart states (worked out, not yet measured: some 200 KB/s with the network's own wrapping).

Two machines find each other in one of three ways. The first two need no server of EverKart's:

1. **On one network** (a LAN, or a VPN between friends): the host's room shows its address; the others
   type it under *Join on this network*. The host's app answers on port 47777 while its room is open,
   only to that network, and only this one question (`game/electron/lan.cjs`).
2. **Anywhere:** *Invite* copies a code; send it to a friend by any chat. They paste it under *Join with
   an invitation*, which copies a reply to send back; the host pastes that. One code per friend. Each
   machine asks a free public service (STUN, `stun.cloudflare.com`) what its address looks like from
   outside, which is all that service ever hears.
3. **The public list**, if this build has one: section 4.

**What cannot be promised.** Most home routers let such a connection through. Some do not: two strict
("symmetric") routers, some mobile and carrier networks, some company networks. There the game says
*The two machines could not reach each other*. What helps: hosting from the other side, a VPN
between friends (then way 1), or a relay (below).

### What is checked

- **The same road for everyone.** Two builds can differ: another EverQuest client, another EverKart.
  Before every app build `tools/prints.py` takes a fingerprint of each track - its road and the
  zone's shape, not its people or light. Joining exchanges fingerprints, and the host can pick only
  tracks that are identical for everyone. A different version of the rules of talking
  (`PROTOCOL`) is turned away with a sentence saying who has to update.
- **Every message** (`game/src/net/protocol.js`): its kind, the length of every list and text, the
  range of every number, whose kart it speaks for, how many a second. What does not fit is dropped.
  A connection code is taken apart and rebuilt from checked pieces, never handed on as it came.
- **No EverQuest data is ever sent** between players: names, choices, kart states and events only.
- **Privacy:** players in a room can see each other's IP address, as in any peer-to-peer game.
  A code is good for one connection; a room is open to strangers only when its host says so.

---

## 4. The public room list (`lobby/`)

For racing people you have not met: a host sets *Who can join* to *Everyone*, and the room appears under
*Online → Public races* for every player whose game uses the same list. It is a small meeting point on
the internet that passes the two connection codes of section 3 and nothing else; the race goes on
without it. **A build without a list's address (`game/src/net/address.js`) shows none of it**, and nothing
else needs it. How to put one up, what it knows and its limits: [lobby/README.md](../lobby/README.md).

- **A host keeps one connection open** and says on it what its room looks like. The room *is* that
  connection: nothing is written down, and a room is gone with its host. While nobody speaks, the
  program sleeps.
- **A guest** reads the list (every five seconds while looking at it) and knocks: its code goes to the
  host's game, which decides, and the reply comes back. Rooms that are full, racing, or built from other
  EverQuest files are shown as such beforehand.
- **Private until opened.** A room is never on the list by itself, and the game says on both screens that
  players who connect can see each other's internet address.
- **Showing someone out:** the host can take a player out of any room; through the list they cannot come
  back to that room. (It knows them by their address, so a determined one who changes it can.)
- **If the list is away,** the room says so and keeps trying; invitations and the local network work on.

It runs on **Cloudflare Workers with a Durable Object**, free plan (checked 2026-12-20 on Cloudflare's own
pages):

| | Free plan | What it uses |
|---|---|---|
| Requests | 100,000 a day; messages on an open connection count 20 to 1 | one per look at the list, one per knock, a few per room |
| Duration | 13,000 GB-s a day; none while it sleeps between messages | close to none |
| Storage | 5 GB | none |
| Past a limit | requests fail until midnight UTC; there is no paid overage | the list is away; everything else goes on |

**A relay (TURN)** would get the last few players through strict routers, by carrying their race. That
is real traffic, so it can cost: Cloudflare asks $0.05 per GB, after a free allowance its own pages
disagree on (the FAQ says 1,000 GB; the overview page says free only with another of its products).
It stays an optional setting for a player who brings their own, never something EverKart pays for.

Sources: [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/),
[limits](https://developers.cloudflare.com/durable-objects/platform/limits/),
[TURN](https://developers.cloudflare.com/realtime/turn/), [TURN FAQ](https://developers.cloudflare.com/realtime/turn/faq/).

---

## 5. Checking it

| | |
|---|---|
| `game/test/net.test.mjs` | messages, codes, rooms, and whole races between three machines over a slow, lossy pretend network: the same order and times on each |
| `game/test/lan.test.mjs` | the host's door: what it answers, what it turns away |
| `node game/tools/online_check.mjs <outdir> [track] [patience]` | two browsers play through the real screens and a real connection: invitation, reply, room, race, results, the next race, a player leaving |
| `game/test/lobby.test.mjs` | the public list's rules: who is on it, who may knock, its limits |
| `node game/tools/lobby_check.mjs <outdir>` | the public list from end to end: Cloudflare's runtime on this machine, two browsers; also with the list gone in the middle of a race |
| `node game/tools/session_check.mjs <outdir>` | split screen from the title to the results, and race after race |
| `node game/tools/perf_check.mjs <track> q="players=2"` | the frame rate with two (three, four) views |

## 6. Left to do

- Play it: two machines on one network, then two homes over the internet. The checks above run on one
  machine, and only a real network shows what a real network does.
- Split-screen players in an online race together; online cups; voting for the next track.
- Split-screen campaign.
- Moving the host to another machine when the host leaves, if it is ever missed.
