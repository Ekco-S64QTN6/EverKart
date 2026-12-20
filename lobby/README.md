# The public room list

A very small program on the internet where EverKart players find each other: hosts who want company put
their room on its list, others pick one and knock. It passes one connection code each way and steps
aside: the race runs straight between the players' machines. If it is down, nothing else is:
invitations, the local network and races under way do not need it.

It runs on **Cloudflare's free plan**, which has no paid overage: past a day's allowance (100,000
requests, or somebody looking at the list for some 140 hours) it answers no more until midnight UTC,
and nobody is sent a bill.

## Put one up (once, five minutes)

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up). No card is asked for.

```bash
cd lobby
npm install
npx wrangler login        # opens the browser: allow it
npm run deploy            # puts it up, and writes its address into ../game/src/net/address.js
cd ../game && npm run dist
```

The first time, Cloudflare asks for the name of your `workers.dev` address. **That name is public** (it is
in the game's code), so do not take your own: `everkart-` and a word will do.

Take it down again with `npx wrangler delete`, and set `LOBBY` back to `''` in `address.js`.

## What it knows

- **A room on the list:** the host's player name, the track, the class, how many are in, whether they are
  racing, and short fingerprints of the tracks (so the game can say beforehand whether two copies match).
- **Addresses:** like any web server it sees the address of whoever talks to it. It uses that for its
  limits while the connection is open. It shows it to nobody, writes it nowhere and keeps no log.
- **Two players who connect** do see each other's internet address: that is what a race without a server
  in the middle means. The game says so on both screens, and a room is private until its host opens it.

## Its limits

| | |
|---|---|
| Rooms | 200 in all, 3 from one household; a host that falls silent is dropped after 75 seconds |
| Knocks | 12 a minute from one household, 8 at one door at once |
| What passes through | connection codes of EverKart's own form and nothing else: it cannot carry a chat |
| A player shown out of a room | cannot come back to it through the list (from the same address) |

## Working on it

`src/rooms.js` is all it does, `src/index.js` puts it on Cloudflare. The messages are checked by the
game's own `game/src/net/protocol.js`.

| | |
|---|---|
| `cd game && npm test` | its rules, with pretend connections (`game/test/lobby.test.mjs`) |
| `node game/tools/lobby_check.mjs <outdir>` | the real thing on this machine: Cloudflare's runtime, two browsers, a room opened, found, joined, raced and closed |
| `LOBBY=https://... node game/tools/lobby_check.mjs <outdir>` | the same two players on the list you put up (their room shows on it for a minute) |
| `cd lobby && npm run dev` | one on this machine; the game uses it with `?lobby=http://localhost:8787` |
