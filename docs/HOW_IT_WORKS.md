# How EverKart works

EverKart is two things: a **build** (Python, `tools/`) that reads the player's EverQuest files
and turns them into game data, and the **game** (three.js in Electron, `game/`) that races on
that data. Nothing from EverQuest is in the repository; everything below is made on the
player's machine from their own files.

## What comes from EverQuest

| In the game | Where it comes from |
|---|---|
| The zone around the track | the zone's `.s3d` world mesh, its textures and its baked vertex lighting |
| The track | a modelled road laid along a route planned over the zone's real floor: the zone's own floor texture (at the zone's own texture scale, lit by the zone's baked light), banded kerbs in the zone's trim, low walls in the zone's stone along both edges, each edge out to the zone's own walls; the zone's ground shaped to sit just under it; round an island whose shore drops into the sea, a sand beach at the water's edge in the zone's own sand (Erud's Crossing) |
| Trees, braziers, banners, furniture | the zone's placed objects (`objects.wld` + `<zone>_obj.s3d`), including those built as a rig with a mesh per bone (the swaying trees of Mischief and Growth); only clutter standing on the road is removed |
| Dragons, drakes, wurms, giants, wolves, orcs, guards | the zone's `<zone>_chr.s3d`, skinned, playing their own EverQuest animations; models without an animation borrow it from a matching skeleton, as EverQuest does |
| Racers | all 13 classic player races, male and female (`global_chr.s3d`, iksar from `global4_chr.s3d`), in every armor set the race has (and the classic caster robes - the race's own robe body in EverQuest's `clk` cloths - for Human, Erudite, High Elf, Dark Elf, Gnome and Iksar; seated, cut at the waist), and EverQuest NPC models. Each is seated as a kart driver from its own standing pose: sitting up, head level, legs stretched ahead in the kart's tub, both hands on the steering wheel |
| Weapons, shields and armor | EverQuest's held items (`gequip.s3d`: ~90 swords, daggers, maces, axes, two-handers, polearms, staves and shields, sorted by their textures) on the characters' hand and shield bones; every fighter armed at random for a fighting style its race favours (sword and board, two-handers, dual wield, casters, monks), and dressed in one of its race's armor sets (leather, chain, plate) |
| Life beside the track | EverQuest being played in each zone by its own races: parties camping the zone's monsters (sitting to rest, buffing, pulling, killing, looting, resting again), raids at a plane's zone-in rezzing after a wipe, players running through and trains of monsters on their heels, a crowd cheering the karts by; each zone's own life (`life`: guards on their beat, smiths, woodcutters, druid circles, chases, rituals, campfires, caravans - and onlookers who turn their heads after a kart, cheer, or shake a fist at one that cuts too close), set among the zone's own objects (a campfire, an anvil, a wagon from `<zone>_obj.s3d`); named NPCs at their real spawn points (Brewall's maps), raids, kiters, a monk training racnar, dragons breathing fire at passing karts, and the sea's creatures off a beach - sharks circling, swordfish and fish leaping, mermaids watching (`people`, `scenes`, `vignettes`, `npcs3d` in `tracks/*.json`) |
| Karts | an original design, built from EverQuest textures (plank wood, iron) and flying real EverQuest banners |
| Spells (items) | EverQuest's spell icons and each spell's own particle effect: `spells_us.txt` gives the effect, `spellsnew.eff` its emitters, `spellsnew.edd` each emitter, with the sprites in `SpellEffects/` |
| Sky (outdoor zones) | the sky set its zone header names, drawn as EverQuest draws it (below): EverQuest's own sky and cloud domes from `sky.wld` (their vertices and texture mapping), each layer drifting at the client's own rate and coloured by the hour, the sun and the moon on their own tracks; sky 0 is no dome (the zone's fog colour is its sky: Faydark, Everfrost, Nektulos); each zone's fog colour and distances are its real header values (`tracks/zone_headers.json`), the fog tinted by the hour as the client tints it |
| Weather | rain where it rains in Norrath and snow in the north, rolled at random each race (the Weather option): falling streaks with EverQuest's own splash rings (`rainring.bmp`) and its snowflake (`snowflake.bmp`, both in `gequip.s3d`), a grey sky, the fog closing in, lightning and EverQuest's thunder in a storm |
| Music | the zone's `.xmi`, converted to MIDI and played **as EverQuest scored it** through FluidSynth and a General MIDI soundfont (below). Beside it, **DJ NeoBitz's** remixes of EverQuest's tunes, shipped with the game (`game/src/soundtrack/`, not from the player's files), on the tracks he remixed and in the menus. Options → Audio → Soundtrack chooses; zones without music of their own borrow the nearest EverQuest theme |
| Sound effects | EverQuest's own sounds (`snd*.pfs`): the mine-cart rumble for your kart, casting, spell hits, thunder, teleport, a wolf's howl, the level-up ding at the finish |
| Animated textures | fire, lava, smoke and water cycle their EverQuest frames at EverQuest's own rate |

Not from EverQuest: the HUD, menus, minimap and chevron boards.

## The music

EverQuest's own music is MIDI: `tools/export_music.py` turns each zone's `.xmi` into standard MIDI
(`xmi2mid.py`), finds where the tune comes round to its start (`midi_loop.py`: whole bars, on the beat)
and plays it through FluidSynth with a General MIDI soundfont (the Windows Setup brings FluidSynth and
the MuseScore General soundfont).

DJ NeoBitz's remixes come cut out of his long mixes by `tools/soundtrack.py`: each song plays its
opening once, then loops a stretch of its middle (`loopStart` / `loopEnd`), the loop's ends chosen where
the music sounds most alike.

Both kinds loop without a seam and are brought to the same loudness (-16
LUFS), so changing the option, or the track, never makes the player reach for the volume.

## The race intro

Built from the track, with nothing to set up. First comes a **flyover**: a drone runs down
the road past each of the course's sights, cut together in course order. Then comes one
**crane move** from high in front of the grid, down over the racers, into your chase camera,
followed by the countdown.

## The sky, the fog and the time of day

EverQuest's sky is not a picture: each sky set in `sky.wld` is two of its own dome meshes - the sky
(opaque) and the clouds under it (half see-through; opaque in the Plane of Fear's red sky) - with
the sun and the moon between them on a little skeleton turned by four-key rotation tracks. The
client pans each layer at its own rate (the normal sky's dome once in 120 s, its clouds once in
20 s), and colours both by the hour: a gradient from a horizon colour to a pole colour, multiplied
by the texture. The colours, and the colour the zone's fog is blended with each hour, are compiled
into the client; they were measured from it by the EQEmu project (its docs' "Sky System" and "Fog
System") and are used as measured (`game/src/world.js` `EQ_SKY_HOUR`, `EQ_FOG_HOUR`). An hour of
Norrath is three minutes, as in EverQuest.

The fog, checked against frames of the Project 1999 client (the one the player has): a zone with
no dome (Nektulos, Greater Faydark) hazes into its header's fog colour - Nektulos' within a few
percent at midday - darkening at night and reddening round sunrise and sunset by the client's hourly
blend; a zone **under** a dome hazes into the colour of its sky's horizon, whatever its header says
(Lavastorm's dusk haze is purple, not its header's red; Butcherblock's violet; North Karana's midday
haze the pale blue of its horizon). EverKart does the same. North Karana, Butcherblock, the East
Commonlands, Unrest and Erud's Crossing have no header on record: their sky sets are estimated
(North Karana's fog measured off a Project 1999 frame).

What EverKart did before (2026-11-29), and why it did not look like the zone:
- one stretched sphere with the sky texture and the cloud texture added on top (additive, so the
  clouds washed the sky out) instead of EverQuest's two domes; the clouds drifted 12 times slower
  than EverQuest's and the sky layer not at all;
- a made-up day / dusk / night tint on both layers instead of the client's horizon-to-pole colours
  (EverQuest's dawn is red-orange at the horizon and violet overhead, its dusk purple, its night a
  dark navy);
- the sun and the moon on an invented arc, drawn over the clouds, a fifth of the sun's size;
  EverQuest's sun rises and sets on one circle and its moon on another (overhead at midnight);
- a band of fog colour painted up from the horizon (not in EverQuest), and fog that only dimmed
  with the light: EverQuest blends the fog with an hourly colour - near black at night, a red tint
  round sunrise and sunset - and under a sky hazes into the sky's own horizon colour;
- a day of 12 minutes instead of EverQuest's 72.

Not in EverQuest's files, so not in EverKart: stars (the classic sky has no star texture - its
night is the day's textures under the night colours, and the moon), moon phases, the moons of
Luclin (other skies, other expansions), a separate dusk mist (in Greater Faydark the dusk haze is
its fog under the dusk colour). The Plane of Fear and the Plane of Growth hold their hour.

## No pop-in

Everything beside the track is in the scene and on the GPU before the race intro starts (every
shader compiled, every texture uploaded). What is drawn is decided each frame from the camera's
view of *that* frame, out to the fog's far edge; anything that appears, vanishes, respawns or
resets (travellers coming and going, a monster popping, a corpse rotting away) does so only out of
sight. `game/tools/pop_check.mjs` checks it (0 on every track, intro and racing).

## The update budget

Life beside the track costs little: in view and near (or reacting to a kart) it is updated fully
every frame; in view but far, its animation every other frame and its behaviour ten times a second;
out of view, its animation waits (caught up the moment it is seen) and its behaviour runs twice a
second on the time gone by. Walks and patrols measure the ground once when they start, not with a
ray every frame, and each character is drawn in one go: EverQuest splits a character into a piece
per texture (13 on average, up to 24), each piece was a draw of its own with its own copy of the
skeleton; at load the pieces are merged into one mesh over one texture (the model's textures packed
side by side, each piece's repeating texture wrapped inside its own tile by the shader).
`game/tools/perf_check.mjs` measures the frame rate on this machine's GPU.

## The build (`tools/`)

| Tool | Job |
|---|---|
| `eqfiles.py` | where EverQuest's files are read from: `Everquest/` (or `EVERQUEST_DIR`) |
| `s3d.py`, `wld.py` | read EverQuest's `.s3d` archives and `.wld` fragments (meshes, UVs, vertex colours, materials, skeletons, placements) |
| `extract_zone.py <zone>` | zone → `work/zones/<zone>/` mesh, textures, materials, objects |
| `export_gltf.py <zone>` | zone + placed objects → `game/public/zones/<zone>.glb` (render and collision) |
| `navgrid.py` | the drivable-route planner over the zone's floor (floor levels, walls, steps, drops, architecture). A stretch it cannot drive stops the build and is named, waypoint to waypoint: nothing is drawn across a wall or a drop unless the track says there is a bridge |
| `export_track.py <track>` | `tracks/<track>.json` waypoints → the routed racing line, the road's free width on each side, the start grid, junctions |
| `eq_chr.py`, `export_npcs.py`, `export_drivers.py` | pose EverQuest's character models (any animation frame) and export them |
| `export_spellfx.py`, `export_fx.py` | the spells' EverQuest particle effects and sprites |
| `export_sky.py` | EverQuest's sky domes, sun and moon (`sky.s3d`) |
| `export_sfx.py` | EverQuest's sound effects |
| `xmi2mid.py`, `export_music.py`, `midi_loop.py`, `audio.py` | EverQuest `.xmi` music → standard MIDI → the tune as EverQuest scored it, looped at its own end, at one loudness |
| `soundtrack.py` | DJ NeoBitz's mixes → the songs in `game/src/soundtrack/` (development: not part of the build) |
| `mapview.py`, `floorplan.py` | top-down views of a zone, its floors, objects and a track's route (making tracks) |
| `build.py` | runs all of it (each step again only when what it is made from changed; tracks side by side), then packages the desktop app |
| `prints.py` | the tracks' fingerprints (online races only offer tracks that are the same on every machine) |
| `windows/` | the Windows Setup: `build.sh` stages and compiles `installer.iss` (Inno Setup) under Wine |
| `tests/` | checks of the planner, the track files and the music, on small made-up ground: no EverQuest files needed |

## The game (`game/src/`)

| File | Job |
|---|---|
| `main.js` | one screen, one loop: the menus, then a race on a stage, then the menus again - the page is never reloaded |
| `stage.js` | where a race runs: the zone, its course, people, sky, weather and music; kept for a restart, given back when done |
| `session.js` | a race from the grid to the results: who drives what, pausing, messages, the results |
| `sim.js` | the race itself, in steps of a sixtieth of a second whatever the screen's rate |
| `view.js`, `camera.js`, `hud.js` | one player's part of the screen: the chase camera, lap, place, spell, map |
| `intro.js` | the flyover and the crane move |
| `input.js`, `bindings.js` | the players' seats: a controller or (half) a keyboard each, what every button does, the player's own changes |
| `rng.js` | one seed per race, for everything that decides it |
| `net/` | races between machines: the connection, the room, what is said and how it is checked, the race itself (docs/MULTIPLAYER.md) |
| `world.js` | loading a zone (glTF), its look (fog, sky, light), collision raycasts |
| `course.js` | the track surface: the road, kerbs, walls, arches, chevrons, the minimap |
| `roadbed.js` | shaping the zone's ground to sit just under the road |
| `kart.js` | kart physics: grip, drifting, mini-turbos, jumps; each kart's own profile multiplied in |
| `racers.js` | who drives how, by racer code: the kind of kart (balanced, heavy, quick, lightweight: top speed, acceleration, steering, grip, weight), the computer's personality, the favourite spell |
| `race.js` | the track's line, progress and laps, CPU drivers (each racing to its personality, with a rhythm of its own) and rubber banding |
| `npcs.js` | the zone's inhabitants: named NPCs, camps, raids, travellers and trains, crowds, herds; what is drawn and how often each is updated |
| `life.js` | each zone's own life (`life` in the track): loopers, workers, onlookers who react to the karts, conflicts, scenes that tell a story; the zone's objects as props |
| `loadout.js` | who carries what beside the track: a class its race can be, the weapons and armor of that class, never two alike side by side |
| `items.js`, `eqfx.js` | spells as items, and EverQuest's particle effects |
| `weather.js` | rain and snow by zone |
| `music.js` | the zone's tune, in the soundtrack chosen, looped without a seam |
| `frontend/` | every screen outside the race: title, main menu, racer carousel, track cover flow, campaign (cups, standings, podium), options, loading (`frontend.js`), the 3D showroom of karts behind them (`showroom.js`), one stylesheet (`frontend.css`) |
| `settings.js` | the player's options, kept between sessions; the race reads them |
| `ui.js` | the racer and track lists, the race's results screen |
| `checks.js` | what the checking tools ask of a running race |

The desktop app (`game/electron/`) serves the built game from an `app://` scheme, starts
fullscreen, answers friends on the local network while a room is open (`lan.cjs`), and writes a log of each session (Linux `~/.config/EverKart/logs/`, Windows
`%APPDATA%\EverKart\logs\`).
