<p align="center">
  <img src="docs/images/banner.svg" alt="EverKart: kart racing through the zones of Norrath" width="100%">
</p>

<p align="center">
  <img alt="Version 0.4.0" src="https://img.shields.io/badge/version-0.4.0-f6c453?style=for-the-badge">
  <img alt="Status: alpha" src="https://img.shields.io/badge/status-alpha-c2410c?style=for-the-badge">
  <img alt="Platforms: Linux and Windows" src="https://img.shields.io/badge/platform-Linux%20%7C%20Windows-2b1a10?style=for-the-badge">
  <img alt="EverQuest files: bring your own" src="https://img.shields.io/badge/EverQuest%20files-bring%20your%20own-5a1d0c?style=for-the-badge">
  <br>
  <img alt="three.js" src="https://img.shields.io/badge/three.js-r170-000000?style=flat-square&logo=threedotjs&logoColor=white">
  <img alt="Electron 39" src="https://img.shields.io/badge/Electron-39-47848F?style=flat-square&logo=electron&logoColor=white">
  <img alt="Python 3.10+" src="https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white">
  <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="Controller support" src="https://img.shields.io/badge/controller-supported-555555?style=flat-square&logo=steam&logoColor=white">
</p>

<p align="center">
  <b>A kart racer through real EverQuest zones</b>: the actual zone geometry, textures and lighting,<br>
  EverQuest's own creatures and characters beside the track, EverQuest races at the wheel,<br>
  and each zone's own music, all built from <b>your own EverQuest files</b>.
</p>

<p align="center">
  <a href="#-getting-started">Getting started</a> ·
  <a href="#-controls">Controls</a> ·
  <a href="#-tracks">Tracks</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

## ✨ Features

- **Eighteen tracks through classic Norrath.** Veeshan's Peak, Temple of Veeshan, Kael Drakkel,
  Greater Faydark, Butcherblock, North Karana, the Commonlands, the Planes of Fear, Hate,
  Growth, Mischief and Sky, and more. In the Plane of Sky, climb a glass road through
  flocks of drakes and harpies, past the Spirocs and up to the Eye of Veeshan.
- **EverQuest's skies and weather.** Each zone shows its own sky as EverQuest draws it - its own
  sky and cloud domes drifting overhead, coloured hour by hour as the client colours them, the
  sun and the moon on their own paths - through EverQuest's 72-minute day; rain sweeps the
  Karanas and Faydwer and snow falls on Everfrost, with lightning and thunder in a storm.
- **The zone is alive.** Named NPCs stand at their real spawn points, and dragons breathe fire
  at passing karts. An 18-strong raid takes on Silverwing in Veeshan's Peak, and a monk trains
  racnar down a hallway. Every zone has its own life beside the road: parties camping, trains,
  Butcherblock's dwarves at their forge, Faydark's druids chanting at a fairy ring, Cazic-Thule's
  cultists round a green fire, a tea party in the Plane of Mischief - and onlookers who cheer you
  by, or shake a fist when you cut too close.
- **49 racers who drive differently.** All 13 classic player races, male and female, in every armor
  set (and EverQuest's classic caster robes for the races that wear them), plus EverQuest NPC models,
  seated in hand-built karts flying EverQuest banners. Each has a kind of kart - balanced, heavy,
  quick or lightweight - shown with its speed, acceleration, handling and weight as you pick from a
  turning showroom of the real racers. Heavy karts shove light ones aside.
- **A campaign.** Four cups across Norrath with points, standings and a podium, and gold,
  silver and bronze trophies to win.
- **Spells as items.** Spirit of Wolf, Flame Bolt, Ice Comet, Snare, Gate, Invisibility and more, each with
  its own particle effect from EverQuest.
- **Kart racing done right.** Drifting with mini-turbos, rubber banding, CPU rivals who each race in
  their own way (aggressive, defensive, a drifter, ...) and save their favourite spell for the right
  moment, a course flyover before every race, and full controller support with every button yours
  to change.
- **Race your friends.** Split screen for up to four, and online rooms for up to eight, straight
  from machine to machine: no account, no server, nothing to pay.
- **EverQuest's sound.** Race mix adds rhythm and instrumental parts to all 18 courses.
  Choose it, DJ NeoBitz’s remixes or the original scores in Options → Audio → Soundtrack.
  The menus play DJ NeoBitz and the finish line gets the level-up ding.

> [!IMPORTANT]
> **EverKart contains no EverQuest files.** You copy your own EverQuest folder into the project
> and the build makes the game from it. The game you build contains EverQuest's art, so it is
> yours alone: please don't share builds.

## 🚀 Getting started

You need your own EverQuest files: EverKart is built and tested with the
[Project 1999](https://www.project1999.com/) client.

### 🪟 Windows

1. Download the project: **Code → Download ZIP** at the top of this page, and unpack it.
2. Double-click **`Install EverKart`** in its main folder. It downloads EverKart's Setup from the
   [latest release](https://github.com/Ekco-S64QTN6/EverKart/releases/latest) (about 190 MB) and starts
   it. (Or download **`EverKart-Setup.exe`** from that page yourself and run it: the same thing.)
3. The Setup asks where your EverQuest is (it usually finds it), checks that every file the game needs
   is there, and builds EverKart from them on your computer: a few minutes, with a progress bar. Nothing
   else to install, and no administrator rights needed.
4. Start **EverKart** from the Start menu or the desktop.

When a new version comes out, the game offers it when it starts: **Update now** downloads it,
installs it and rebuilds only what changed. The installers are not signed, so Windows may warn about
them the first time: **More info → Run anyway**.

### 🐧 Linux

1. Get the project: `git clone https://github.com/Ekco-S64QTN6/EverKart.git`, or **Code → Download ZIP**.
2. Copy everything in your EverQuest game folder into the project's **[`Everquest/`](Everquest/)**
   folder, so that `Everquest/global_chr.s3d` exists.
3. Run **`./install.sh`**. It checks for Python and Node.js (and, for the zones' own music,
   FluidSynth and a soundfont), offers to install anything missing, builds the game and adds
   **EverKart** to your applications menu (Games).

The first build pulls 18 zones, their creatures, the racers, effects, sounds and music out of your
EverQuest files: a few minutes, and about **2.5 GB** of disk space. Full details, options and
troubleshooting are in **[docs/INSTALL.md](docs/INSTALL.md)**.

### 🏁 Race

EverKart starts fullscreen; **F11** toggles a window.

## 🎮 Controls

| | Keyboard | Controller |
|---|---|---|
| Steer | ← → / A D | Left stick, D-pad |
| Accelerate | ↑ / W | A |
| Cast your spell | E / Shift / Ctrl | B |
| Brake / reverse | ↓ / S | X |
| Look behind (hold) | Q / C | Y |
| Hop / drift (release for a mini-turbo) | Space | LB / RB |
| Back on the track | R | Back / View |
| Pause | Esc / P | Start / Menu |

The buttons are named as on an Xbox controller, and sit where a sixteen-bit kart racer had them.
Options → Controls has a second layout, **Triggers** (RT accelerates and LT brakes, both
pressure-sensitive; the rest stays), and every key and button can be changed there.

In split screen each player has a controller of their own, or half the keyboard: W A S D with Space
(drift) and E (spell) on the left; the arrows with Right Ctrl and Right Shift on the right.

**Drifting** — Hold drift while turning at speed. Steer into the turn to charge faster
or steer out to take a wider bend. Release at blue sparks for a short turbo or orange for a longer one.

**Slipstream** — Stay close behind a moving kart on the throttle for about 0.8 seconds.
When the draft meter fills, pull alongside to pass. The boost fires automatically and leaves
your spell available. Braking cancels a turbo.

**Engine classes** — 100cc is the standard pace. 50cc runs 5% slower and 150cc runs 36% faster.
Heavier racers have an advantage on straights. Light racers keep more speed through corners,
and quick racers recover sooner after impacts.

## 🏁 Tracks

| Track | Zone | Race |
|---|---|---|
| **Veeshan's Peak** | Through the dragons' halls, past Hoshkar's island to Phara Dar's lair | Point to point, ~10,300 |
| Temple of Veeshan | Dragon halls of the north wing | 3 laps |
| Kael Drakkel | Around the giants' arena | 3 laps |
| Greater Faydark | Forest trails under Kelethin | 2 laps |
| Oasis of Marr | Around the oasis, across the dunes | 2 laps |
| Everfrost Peaks | Ice canyons and the frozen plain | 2 laps |
| Nektulos Forest | Under the dark canopy | 2 laps |
| Lavastorm Mountains | Between the lava flows | 2 laps |
| Plane of Fear | Past the temple of Cazic-Thule | 2 laps |
| Plane of Hate | Innoruuk's great hall and the church square | 6 laps |
| **Plane of Sky** | From Fairy Island up to Butterfly Island | Point to point, ~18,500 |
| Plane of Growth | Around Tunare's tree | 2 laps |
| Plane of Mischief | Bristlebane's garden | 3 laps |
| Estate of Unrest | Round the haunted mansion | 4 laps |
| Butcherblock Mountains | From the docks to the gates of Kaladim | 2 laps |
| North Karana | Past the druid circle and through the wizard spires | 2 laps |
| East Commonlands | The road from the gates of Freeport | 2 laps |
| Erud's Crossing | Between the island shallows and the open sea | 3 laps |

Veeshan's Peak is the reference track: the others are being brought up to its standard (see
the [roadmap](ROADMAP.md)).

## 🔧 How it works

```mermaid
flowchart LR
    A["📁 Everquest/<br/>your EverQuest files"] -->|read only| B["🐍 tools/build.py<br/>zones · routes · NPCs<br/>effects · sound · music"]
    B --> C["game/public/<br/>the game's data"]
    C --> D["🏎️ EverKart<br/>three.js + Electron"]
    D --> E["🐧 AppImage<br/>🪟 Windows installer"]
```

The build reads EverQuest's own archives (`.s3d` zones and characters, `.wld` geometry,
`spellsnew.eff` effects, `snd*.pfs` sounds, `.xmi` music). For each track it plans a drivable
route over the zone's real floor and lays a kart track along it. It poses EverQuest's character
models in their own animations, and packages everything into a desktop app.

How every piece is made is described in **[docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md)**, and
how to turn a zone into a track in **[docs/TRACK_GUIDE.md](docs/TRACK_GUIDE.md)**. How
split screen and online races work is **[docs/MULTIPLAYER.md](docs/MULTIPLAYER.md)**.

## 📂 Project layout

```
everkart/
├── Everquest/        📁 your EverQuest files go here (empty in the repository)
├── game/             🏎️ the kart racer: src/ (three.js), electron/ (desktop app), tools/ (tests)
├── tools/            🐍 the build: reads Everquest/, writes the game's data (build.py runs it all);
│                        windows/: the Windows Setup
├── tracks/           🏁 one file per track: route, inhabitants, scenes, music
├── lobby/            🌐 the public room list (a tiny program on Cloudflare's free plan)
├── docs/             📖 install guide, how it works, how to make a track
├── Install EverKart.exe  🪟 Windows: downloads the Setup from the latest release and starts it
├── install.sh        🐧 Linux installer
├── ROADMAP.md        🗺️ the plan and what is being worked on
└── CONTRIBUTING.md   🤝 working on EverKart
```

## 🛠️ Development

```bash
python3 -m venv .venv && .venv/bin/pip install -r tools/requirements.txt
.venv/bin/python tools/build.py vpeak   # one track's data (fast), no app build
cd game && npm install && npm run dev   # the game in a browser with hot reload: localhost:5199
npm run dist                            # the desktop app for this system
npm run dist:win                        # the Windows Setup, on Linux too (needs Wine)
npm test                                # the checks that need no EverQuest files
```

Start a race directly: `http://localhost:5199/?track=vpeak&nointro`. The desktop app takes
`--track=kael --racer=OGM_3 --windowed --mute --laps=1`. See [CONTRIBUTING.md](CONTRIBUTING.md).

## 🗺️ Roadmap

Every track is being brought to Veeshan's Peak's standard, one play-test at a time; online races
are new and want real networks under them. The full plan is in **[ROADMAP.md](ROADMAP.md)**.

## ⚖️ Legal

EverKart's code, documents and original art are free software under the **[MIT licence](LICENSE)**.
It covers nothing of EverQuest's.

EverKart is a free, non-commercial fan project. It is **not affiliated with, endorsed by or
sponsored by Daybreak Game Company LLC** or the Project 1999 team. *EverQuest* and *Norrath* are
trademarks of Daybreak Game Company LLC.

This repository contains **no EverQuest files and nothing made from them**. All of EverQuest's
art, models, sounds and music come from the player's own copy, at build time, on the player's
own machine. Builds of the game contain that material and must not be distributed, whatever the code's
licence. The Windows Setup holds none of it: it builds the game from the player's own files.

The one exception is the soundtrack in `game/src/soundtrack/`: **DJ NeoBitz's** remixes of
EverQuest's tunes (the original music by Jay Barbeau and the EverQuest sound team), included with
credit. They are his work, not covered by the MIT licence.

## 🙏 Acknowledgements

- [Project 1999](https://www.project1999.com/): keeping classic EverQuest alive
- **DJ NeoBitz**: the remixes of EverQuest's music the game plays
- **Brewall's EverQuest maps**: where Norrath's named NPCs stand
- [pqdi.cc](https://www.pqdi.cc/): classic zone header data (fog, sky, view distance)
- **LanternEQ**: research into EverQuest's music files and its sky
- **The EQEmu project's client documentation**: EverQuest's sky and fog colours through the day
- [three.js](https://threejs.org/), [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh),
  [Electron](https://www.electronjs.org/), [Vite](https://vitejs.dev/), [FluidSynth](https://www.fluidsynth.org/),
  the [MuseScore General](https://musescore.org/) soundfont, [Inno Setup](https://jrsoftware.org/isinfo.php)
- Everyone who ever trained a train of racnar to the zone line
