# EverKart — Roadmap

**Race through Norrath.** A kart racer through real EverQuest zones. Read this before
touching anything — it is the design north star and the record of what the user expects.

---

## 1. Vision

The player should feel like they're *in EverQuest*, not in Mario Kart wearing an
EverQuest hat.

> **The racing is kart racing. Everything you see and hear is EverQuest.**

- **Racing:** a proper arcade kart racer — the standard every commercial kart game meets.
- **Everything else:** the zone's real geometry, textures, lighting, objects, inhabitants,
  sky and music. A screenshot of the Veeshan's Peak track should make an EQ player say
  *"that's VP — there's Hoshkar's lair"*.

Not doing: recreating Mario Kart (no Nintendo characters, art, items or music); shipping any
EverQuest data (each player builds the game from their own EverQuest files); EQ simulation
(NPCs are scenery that *looks* like EQ gameplay).

---

## 2. The quality bar (what "done" means)

These are the user's expectations. Meet them by default — the user should never have to ask.

### A kart racer, built the way kart racers are built
- **A defined track:** a modelled road surface you can always see, clear edges (kerbs),
  continuous barriers or the zone's own walls along the whole course — never stubs, gaps,
  random fence pieces, or a road that fades into the ground.
- **A smooth surface:** no jolts, steps, seams, bumps, or geometry poking through; banking
  and slopes that flow.
- **Clean geometry:** nothing sliced, stretched, floating or z-fighting; no zone object in the
  road; architecture (arches, columns, door frames) intact and passed through cleanly.
- **Kart mechanics:** drifting and mini-turbos, items, off-road slowdown, rubber-banded CPU
  racers that stay in the race, a chase camera that never pops or clips, a clean start
  (no rescues, no camera glitches on the grid).
- **Presentation like a commercial kart game:** a pre-race track flyover that shows the course
  and its sights, a smooth dolly down the starting grid into the chase camera, skippable; no
  text describing scenes; nothing that looks like a weekend game jam.

### EverQuest, accurately
- The zone looks like the zone (light, fog, sky, music).
- The route is one an EQ player knows (VP: zone-in → Hoshkar's lair → the pillow room →
  Phara Dar's lair).
- Inhabitants are the zone's own, where they really live: named NPCs at their real spawn
  points (Brewall's maps) in their own looks; common mobs in their areas (P99 spawn maps).
- **Off-track life (the Sega touch):** things happening beside the track that look like real
  EQ gameplay — a raid of 18 well-geared players on a dragon, a monk training a pack of mobs
  down a hallway (not in circles through walls), named dragons breathing fire.

### A professional project
- Top level: README, ROADMAP, CLAUDE.md, `.gitignore`, `Everquest/` (the player's EverQuest
  files) and the project's folders. No leftovers from abandoned directions.
- The user plays the packaged desktop app (Start menu → Games → EverKart). Nothing is done
  until it is in that app and the user has driven it.

---

## 3. Current state (2026-12-21)

**EverKart 0.4.0**

- Plane of Sky closes the Planes Cup. The glass road climbs about 1,900 units from Fairy Island to Butterfly Island.
- The higher chase view holds the kart in the middle through turns. The camera can still follow a grade and shorten its arm under an arch.
- Fixed intermittent missing surfaces during gameplay and capture. The regression check is `game/tools/render_check.mjs`.

- North Karana runs between the spires. Erud’s Crossing has open channels along the inner shore.
- The 49 racers share 31 setups by race. Launch, grip, drift charging and impact weight vary.
  The physics change requires protocol 4 for online races.
- Race mix adds 18 arrangements built locally. Saved soundtrack choices carry over.
- The cinematic intro, road preview, scene casting, equipment and ambient behavior changed across courses.

**Released: 0.3.2** (2026-12-20, on GitHub with the Windows Setup; the game offers updates itself).
Since the user's play-test of 0.3.0, none of it driven by the user yet:
- **Racers that drive differently (0.3.1):** four kinds of kart (balanced, heavy, quick, lightweight)
  for all 49 racers, bumps by weight, computer racers with eight personalities and a favourite spell
  each, the kind and its bars on the racer select screen (`game/src/racers.js`; P4).
- **Caster robes (0.3.2):** EverQuest's classic robes as Caster 1–6 for Human, Erudite, High Elf, Dark
  Elf and Gnome (Iksar: one), cut at the waist in the kart (P4).
- **The 0.3.0 play-test's fixes:** Plane of Hate on a new line (no hairpin, wider, its gates on
  straights), higher race intros and North Karana's griffon flock, Everfrost's ice giants' heads and
  its fort fight, Fear's dracolich, Lavastorm's red sky, Erud's Crossing's boat and swimming
  mermaids, no music change on the last lap (P3, P4). Still open from it: the life beside the track
  (stiffness, spacing, walking groups and trains).

**In 0.3.0 and before:**
- **A public room list** (*Online*, `lobby/README.md`), **a Windows Setup** that builds the game from
  the player's own EverQuest folder and updates itself, and the **MIT licence** for the code.
- **Routes are safe.** A stretch the planner cannot drive stops the build and is named, waypoint to
  waypoint; it used to be joined by a straight line through whatever was there.
- **Eight laps moved to better ground:** Plane of Hate (the great hall and the church square),
  Lavastorm, Everfrost, Growth, Nektulos, Oasis re-routed; Faydark and Butcherblock eased over their
  hills. Numbers in P3.
- **A race is its own thing now:** it starts, restarts and ends without reloading the page, in fixed
  steps, from one seed. On that stand split screen (2-4) and online rooms (up to 8).
- **Controls** as a sixteen-bit kart racer had them, every key and button changeable.
- **DJ NeoBitz's remixes** of EverQuest's tunes on the tracks he remixed (and in the menus), EverQuest's own
  scoring everywhere else, or everywhere (Options → Audio → Soundtrack).
- **Creatures stand on the ground.** Many had been sunk in it: orcs to the shin, dragons, wolves and lions
  to the knee or chest, crocodiles and snakes out of sight altogether (feedback log, 2026-12-20).
- **Who carries what:** a class, weapons and armor per person, no two alike side by side.
- **Tests** (`npm test`, 136 of them) that need no EverQuest files, and a workflow that runs them.

- **Veeshan's Peak is the reference track** — waiting for the user's play-test of the
  2026-11-23 03:18 build. Point to point, ~10,300 units: zone-in platform in the lava cave →
  the octagon hall (one paved junction where the way back leaves through the north-west door)
  → down into Hoshkar's pit, a stone causeway over the lava, the roundabout round Hoshkar's
  island on its own raised deck, back out on the same road → the diamond hall (a monk training
  racnar down its south aisle) → the pillow room (the raid on Silverwing) → the winding
  passages through two door frames → the finish in Phara Dar's lair, Phara Dar facing the
  racers head-on.
- **The track surface (all tracks):** a road ribbon in a zone floor texture laid in the zone's
  own coordinates (no seams where stretches meet), lit by the zone's baked light; each edge out
  to its own wall (the planner's free floor on that side, up to ledges, drops and the footprints
  of columns and lava); banded kerbs in the zone's trim, never across another stretch of road;
  a low wall in the zone's stone along both edges, broken only where the track joins or crosses
  itself; forks paved as one junction; the line's bends rounded at every scale (no kinks). The
  zone's ground is shaped to sit just under the road. Off the road you slow to 60%.
- **The race intro (all tracks)** opens on the course, moves in to two scenes and then
  tracks from the front of the grid to the player's seat before the countdown.
- **The front end (2026-11-22):** a title screen, main menu, racer carousel, track cover flow,
  campaign (four cups, standings, podium, trophies), options and loading screens in one designed
  style over a 3D showroom of the real karts and drivers (P2). Every racer re-seated as a kart
  driver from its own stance.
- **The other 16 tracks** get all of the above automatically. Points of road under 20 across as
  built (2026-12-20): Hate's three gates on its new line (the west archway, 17 at the least; the
  south gate; the south-east doorway: the zone has no wider loop), Unrest 8 (the gate by the house, 15),
  Veeshan's Peak 5 (just under 20), none on the other fourteen. Crushbone was dropped (user, 2026-11-23) for a Karana track
  and a Commonlands track (P3).
- **Controls, classes and racing feel (2026-11-24):** look behind, engine classes 50cc /
  100cc / 150cc chosen before the racer, a second controller layout (Triggers), Start pausing on a
  controller, spin-outs that end facing down the road, karts that trade speed only when they
  really collide, CPU racers that go round a slower kart. Waiting for the user's drive.
- **Life beside every track** (2026-11-29) — EverQuest being played by each zone's own races:
  camps that pull, kill, loot and rest; raids at the planes' zone-ins (rezzing after a wipe in
  Fear and Hate); players and trains running through; a cheering crowd; and each zone's own life
  (`life`: loopers, workers, onlookers who react to the karts, a conflict, a story scene per zone).
  Nothing pops in or out of view. Waiting for the user's drive.
- **EverQuest's own sky** (2026-11-29) — its sky and cloud domes, the client's colours for every hour,
  the sun and the moon on their own tracks, fog as the client blends it; a 72-minute day.
- **Erud's Crossing rebuilt** (2026-11-28) — a sandy 50-wide loop at the water's edge round Kerra
  Isle on a beach built into the zone, sharks, leaping swordfish and fish and mermaids in the sea.
  Waiting for the user's drive.
- **New: Butcherblock Mountains** (2026-11-22) — a lap of ~11,000 along the zone's own dirt
  paths: the shore below the docks, south, east to the giant dwarf statue at Kaladim's gate,
  back west along the southern path and up the central valley; its orcs, dwarves and wildlife
  placed. Waiting for the user's play-test.

---

## 4. Open work (in order)

- [x] December 21 play-test. Remove sideways steering in the chase view, raise it to show more road, correct the rendering fault, and build Plane of Sky before the next trailer.
- [ ] Check the new chase view and Plane of Sky by hand on the desktop build. The automated drives and camera checks are recorded below.

### Follow-up for the local build

- [ ] Check pacing on a controller and class balance with human drivers. Review sightlines on
  the remaining courses, especially dark interiors, and continue the road checks in P3.

### P1 — Veeshan's Peak to the bar (user play-test → fix → repeat)
- [x] **Play-test of the 08:30 build** (user, 2026-11-22), fixed at the source, waiting for the
  next drive:
  - *Lock-up:* the race loop died on the first turbo or spin-out ("rumble is not a function":
    the kart's rolling sound hid the controller-rumble call). Fixed, and the race loop now
    logs any unexpected error and carries on instead of freezing.
  - *Rubber banding:* a CPU far behind got at most +16% top speed but still slowed for every
    bend to a fixed speed, so on a twisty track it never closed. Now: up to +30% top speed
    (Journeyman; Apprentice +21%, Master +38%), quicker acceleration and faster cornering the
    further behind it is; ahead of you it eases off. Checked: 440 units ahead, the pack closed
    the gap in ~5 s.
  - *Narrow road:* the floor measure stopped at sloping floors (sampled to whole units, a
    gentle slope looks like small steps) and at stairs. Fixed: three long narrow stretches
    (up to 190 units at 4 wide) are full width. Left narrow by the zone itself: the north-west
    doorway of the octagon hall (posts). The pillow room's sunken aisle between the dragon
    beds' platforms: the user chose a raised bridge → built (`bridges`): the road rises from
    the room's floor onto its own deck at the platforms' height, 52 wide with walls, and runs
    level across onto the upper floor.
  - *Racers:* faces / arms / legs and how they sit. Now: a steering wheel in every kart,
    each racer's arms solved so both hands hold it (the wheel goes to the hands); a low seat,
    legs stretched ahead in the tub; the head held as it is standing (level, looking ahead -
    hunched stances had tipped it up or down).
- [ ] User play-test of the 2026-11-23 03:18 build; fix everything found at its source.
- [x] **Intro cinematic** (built 2026-11-22, waiting for the user's drive) — a flyover down the
  course past its sights (Hoshkar, the statue hall, the pillow room, Phara Dar at the finish),
  then one crane move over the grid into the chase camera. Replaced the static zone shots and
  the pair-by-pair grid pan, which the user rejected as far below the bar.
- [x] **The octagon junction** (built 2026-11-22) — the hall is one paved junction: the trunk
  wall to wall, the way in (north ramp) and the way back (north-west door) parting at one nose.
  The way back leaves through a narrow doorway between two posts and a raised platform: a
  single-lane gate (~12 wide). Ask the user whether it is too tight.
- [x] **Phara Dar's look** matches the black body and purple wings in the [P99 portrait](https://www.p99.funcamp.net/Phara_Dar). Keep texture set 6.
- [x] **Hoshkar's roundabout, done properly** (built 2026-11-22, waiting for the user's drive):
  the whole out-and-back stretch from the second octagon to the island is built once (the way
  out is the way in reversed: one full-width road, drawn once); a stone causeway at the ring's
  height; an exact elliptical ring round the island on its own raised deck (road, kerbs and
  walls both sides, sides into the lava), the road meeting it at a paved mouth aimed at the
  island's centre; once round anticlockwise, back out.
- [x] **Dragons face the right way** (user; done 2026-11-22, waiting for the user's drive):
  a named NPC can face the racers coming at it (`face: "racers"`: back down the course) or a
  point (`face_at`). Phara Dar faces straight down the final stretch, over the finish arch;
  Hoshkar faces the causeway the karts arrive on.
- [x] **Breath from the mouth** (user; done 2026-11-22, waiting for the user's drive): the
  mouth is found from the model itself (the lower jaw's tip and the upper snout's tip, over
  every piece of the dragon), the fire starts just inside between them and goes out along the
  snout, following the head as it moves.
- [ ] Common VP mobs where they live (racnar, lava drakes, guardian wurms) from the P99 spawn
  map (the Project 1999 wiki's Veeshan's Peak spawn map, registered like the route map).

### P2 — The front end: a game studio's start screen (user, 2026-11-22)
Built 2026-11-22 (`game/src/frontend/`), waiting for the user's look:
- [x] **One look for every screen outside the race** (user) — ember-dark glass panels, gold
  trim, Cinzel titles, Alegreya Sans text, over a 3D showroom of real karts and drivers; the
  race's results and pause screens take the same look.
- [x] **Title screen** — the logo over the showroom, the racers turning by on the turntable,
  "press any button"; main menu: Single Race, Campaign, Options, Quit.
- [x] **Stage select** — a cover flow of the tracks: picture, name, zone, laps, length, racers,
  cup. Its pictures are old screenshots (the old road): retake them (`game/tools/previews.sh`).
- [x] **Options menu** — Video (fullscreen / window, render resolution, race intro), Audio
  (music, effects), Racing (rivals: Apprentice / Journeyman / Master, laps, minimap),
  Controls (the bindings). Kept between sessions. (2026-12-20: every key and button can be changed.)
- [x] **Campaign** — four cups (Antonica, Faydwer, Planes, Dragon), the same seven rivals all
  cup, 10-8-6-5-4-3-2-1 points, standings after each race, a podium, gold / silver / bronze
  trophies kept.
- [x] **Character select as a carousel** — one turning row of the real racers in their karts,
  the selected one on a lit turntable; hold left / right to run through the list (faster the
  longer it is held), up / down for armor, R / Y random. Only the racers near the selection are
  built, so the list can be as long as the models allow.
- [x] **Every character right** — every racer is seated the same way, from its own standing
  pose (`tools/eq_chr.py` `_seat`): the spine sat upright (a hunched or crouching stance too),
  the head held as it is standing (level, looking ahead), each leg solved so the feet stay
  inside the hull (low seat, legs stretched ahead), each arm solved so both hands hold the
  steering wheel (the game puts the wheel at the hands); placed by its hips on the seat and sized by the body above them
  (EverQuest heights, eased so an ogre and a gnome both fit). Faces the right way up and
  looking ahead. Checked racer by racer (`game/tools/racer_sheet.mjs`). Left: the Lord of
  Hate's cape hangs through the back of the kart; seen dead ahead, a few racers' feet show
  under the prow (Iksar, Kerran, Human female); the racers sit still (no idle animation in the
  kart yet).
- [ ] **A bigger racer list** — more of EverQuest's humanoid NPC models as racers (every zone's
  `_chr.s3d`), each checked on the racer sheet.

### P3 — Every track to the bar (the VP recipe: docs/TRACK_GUIDE.md)
- [ ] **Play-test 2026-12-20 (after 0.3.0)** (user):
  - [x] Everfrost: the ice giants have cyclops heads → a creature's texture set now brings its own
    head (head 0 of EverQuest's giant model is the cyclops's; set 3 is the ice giant). North Karana's
    hill giant was a cyclops too: now set 1.
  - [x] Everfrost: a flyover run goes through the zone wall, and shows an ice giant fighting a player
    high up on the wall → the run's whole curve is checked against walls and the ground; the fort's
    fight has the courtyard's height, and nobody is placed where they could not walk from their
    scene's middle (no wall tops, for every scene).
  - [x] Plane of Fear: the dracolich floats above the ground instead of walking on it; there should be
    one, and bigger → its bind pose is centred on its middle and it hung 18 units up: `"grounded":
    true` puts its feet on the ground as it stands; one, at height 36 (it was two at 20, against a
    42-unit bind height: half size).
  - [x] Plane of Hate: a bad experience: too many tight turns, too narrow in places → a new line
    round the great hall: the hairpin round the statue at the north end is gone (tightest turn
    radius 35, was 17; three turns under 60, was six), the road is up to 50 wide (was 40), corners
    rounded to the default radius. The zone's streets allow no wider loop anywhere (none 24 wide all
    the way round): its three gates (the west archway, the south-east doorway, the south gate, each
    about 20 wide) are each now entered straight, never in a turn. 1,037 a lap, 6 laps (as long a race
    as Unrest's). The user drives it again.
  - [x] Lavastorm: the sky is blue at times; it must always be red, as in EverQuest → EverQuest's red
    sky set, the hour held in the afternoon (at night it still went blue).
  - [x] Erud's Crossing: a big brown triangle stuck in the boat → the rigging: a colour-keyed texture
    stored without holes; its background is now keyed out (the exporter, for every model and zone:
    also fish fins, bears' teeth, a treant's branches, ladder rungs).
  - [x] Erud's Crossing: some of the mermaids should move → about half swim slow circles out in the
    water, upright, diving now and then; every mermaid placed chest-deep by the pose she shows (they
    sat on the water). (The leaping fish and the shark are the standard: clean, natural, something
    that could happen in that zone.)
  - [ ] Life beside the track, better but still placeholder-like in places: stiff people, people
    standing too close to each other; walking, trains and standing groups need review. (The group
    pulling a creature and fighting it looks good.)
- [x] **Race intros, every track** (user, 2026-12-20): flyover runs higher up, showing more of the
  course ahead; a run past a flock of the flying griffins (North Karana / East Commonlands) would be a
  nice touch → runs 90 up with nothing overhead (55 past a sight), looking down onto the road ahead,
  under roofs as before; North Karana has a flock of five griffons in a loose V, and the intro flies
  alongside it. The user looks again.
- [ ] **Play-test 2026-11-23** (user): never narrower than ~two karts anywhere (Everfrost,
  Nektulos, Oasis named); item boxes sitting under the road or floating above it; Everfrost's
  grid putting racers off the road; skies wrong in some zones; random rain and EverQuest's other
  weather.
- [ ] **Play-test 2026-11-23, life beside the track** (user): roaming creatures walk onto the road
  and sink into it - keep every creature off the road; the off-track life is generic, boring and
  repetitive - make it varied and specific to each zone; arm and armor the fighters properly
  (armor sets, varied weapons and shields). (2026-11-29: the varied, zone-specific life is the
  "Life beside every track" item below - each zone's races in the armor of its level, camps,
  trains, raids, crowds; travellers now carry their weapons too.)
- [x] **Bunched people, spinning heads** (user, 2026-12-20, screenshots): in Kael four armored people stand
  inside each other on a balcony, and the giants' heads spin in circles; in the Temple of Veeshan a red
  dragon's wing is through a pillar and green strips lie on the road. Fixed at their sources, for every
  track (docs/TRACK_GUIDE.md):
  - *Spinning heads:* the head that follows a kart was turned again every frame when the clip held it
    still (three.js only rewrites a bone that changes). Now always turned from the clip's own pose;
    measured on Kael and Veeshan: no head past the neck's limit.
  - *Bunched:* the four were Kael's storm giants (22 tall) mustered at a person's spacing. Every spacing
    in a scene now grows with its people's size; a fight's monster keeps its whole body clear of other
    scenes (Veeshan's wurm raid was on top of the dragon's hall).
  - *Green strips:* the sides of the hall's green steps, standing up through the lowered road. The road
    bed now brings a step's side down with the step.
  - [x] Temple of Veeshan. Moved the bard and clerics out from behind the braziers. Both are visible from the road.
  - [ ] The user looks again.
- [x] **Route safety** (user, 2026-12-20): a failed stretch used to become a straight line through
  walls or over drops, with one warning in the build's output. Now `tools/export_track.py` stops,
  says which two waypoints and why, and writes nothing; the only way across a gap is a bridge, ramp or
  causeway the track declares, and those are checked too (ends in order, grade, what they cross). Floor
  levels are checked along the whole line. 27 tests on made-up ground (`tools/tests/test_routes.py`).
- [x] **Eight laps on better ground** (user, 2026-12-20; built, waiting for the user's drive). Kinks
  are points where the road's slope changes by more than a kart track's should (`road_check.mjs`);
  wall hits are per computer racer per lap (`drive_check.mjs seeds=4`: 32 racers a track, 544 in all, every one home on all 17, no rescues):

  | Track | What changed | Kinks | Wall hits |
  |---|---|---|---|
  | Plane of Hate | a new lap through Innoruuk's great hall and the church square, 6 laps; every arch taken through its middle | 0 | 1.05 |
  | Lavastorm | round the hills instead of over them; 31 places where the zone poked through, now 0 | 314 → 1 | 0.48 |
  | Everfrost | off the ledge, across the frozen plain | 200 → 12 | 0.50 |
  | Oasis | it had climbed a 24-high plateau and crossed a 50-deep hollow; now round both | 110 → 6 | 0.30 |
  | Butcherblock | the same course, eased over its hills | 107 → 0 | 0.42 |
  | Growth | a gentler line round the tree | 74 → 14 | 0.22 |
  | Nektulos | clear of the stone house it had squeezed past (811-816) | 57 → 0 | 0.8 → 0.47 |
  | Greater Faydark | the same course; what poked through at the ramp (1044) is gone | 20 → 0 | 0.50 |

  - [ ] The user drives all eight. Hate brushes walls most (tight arches, 32 across at the middle),
    then East Commonlands and Kael: is that the road, or the computer racers?
- [ ] **A full handling and route review of every track** (user, 2026-11-24): balance
  long straights against sweeping, flowing bends and a smaller number of deliberate hairpins
  that reward the e-brake hop; smooth bumps and awkward kinks at their source. Check route
  visibility, track width, scenery, barriers, road/kerb texture and intro on every course.
  Plane of Hate is the priority overhaul: keep its speed, open the fog/view distance so the
  architecture is visible, and redesign the lap around larger playable spaces including the
  Church and broad halls, avoiding the tight city streets (built 2026-12-20, above). Use each zone's local floorplan,
  collision mesh and object footprints; no guessed waypoint changes.
- [ ] **A full deep review of every current track** (user, 2026-11-22, next after the pillow
  room bridge): each one checked against the quality bar and fixed, not just a glance.
  - [x] Road width at the source, every track (see the feedback log, 2026-11-22).
  - [x] Road / kerb / barrier textures from each zone (Oasis: stone from its ruins, not a green
    road in the desert; Everfrost: packed dirt with ice kerbs and Halas stone; Nektulos and Fear
    lost a tree-trunk and a fire-gradient barrier).
  - [x] Zone poking through the road (road_check): Oasis's bandit tent (26 spots) gone.
  - [x] Each track's remaining narrow stretches and pokes (2026-12-20, above).
  - [x] East Commonlands 1303 and Mischief 834 / 934: full width (2026-12-20, feedback log).
  - [x] The Temple of Veeshan's start: measured, its grid is level and 52 across (only the hall well past the
    line slopes).
- [ ] **New tracks** (user, 2026-11-22, after the review): find other zones that would make good
  tracks and start building them (the recipe: docs/TRACK_GUIDE.md).
  - [x] Shortlist: outdoor zones with roads and landmarks suit a kart track best (Butcherblock,
    the Karanas, the Commonlands, Kithicor, Steamfont); dungeons are often too narrow.
  - [x] **Butcherblock Mountains** — in the game (Faydwer Cup), 2 laps of ~11,200: no narrow
    stretch, nothing poking through the road; the route keeps to the zone's path round the
    ridge east of the central valley (it had climbed 120 over it). Inhabitants from its own
    models: Crushbone orcs, Kaladim dwarves, brownies, aviaks, fire beetles, snakes, spiders,
    bats; orcs ambushing travellers, Kaladim's guards driving them off. Its fog and sky are
    estimated (pqdi.cc has no header for it).
  - [x] Butcherblock's giant chessboard (a game in progress, skeletons for pawns) and the docks; its
    music is Kaladim's (its own tune is 20 s long). Waiting for the user's drive and ear.
  - [ ] **Nagafen's Lair** (Sol B) — tried and parked: its passages are rivers of lava that drop
    ~20 in falls between levels (north cavern -109, the long hall -67, the lair 74), so the planner
    cannot link them; its side tunnels are 10-20 wide. It needs ramps built over each fall
    (`bridges`) and causeways (`plan_over`) before a route exists. Lord Nagafen: (-1395, -871).
- [ ] Per track: route check, road / kerb / barrier textures chosen from the zone, track
  surface checked down its whole length, intro flyover, then the user's play-test.
- [x] **Crushbone — dropped** (user, 2026-11-23): its ground is too cramped for the bar (about
  half the lap under 10 wide between the moat, 10-high banks and the orc huts; a loop round the
  hill meets a ~7-wide gap at the castle gatehouse). Removed from the game, the build and the
  cups; replaced by a Karana track and a Commonlands track (below).
- [x] **North Karana** (user, 2026-11-23: "ditch Crushbone for Karanas and Commonlands") — in
  the game (Antonica Cup). Two laps of about 11,000 units each pass the druid circle,
  run through the wizard spires and return past the outpost. Wizards open a gate beside
  the road and a druid kites a cyclops.
- [x] **East Commonlands** (user, 2026-11-23) — in the game (Antonica Cup): 2 laps of ~8,200
  from below the Freeport gate up the winding road, across to the east plain and back past the
  Nektulos turning. Three short stretches ~10 a side; nothing through the road. Deathfist orcs,
  the Freeport militia, travellers, pumas, wolves; an orc raid and the militia driving orcs off.
  East Freeport's music (the zone has none of its own).
- [ ] North Karana and East Commonlands next: the user's play-test; scenes at their landmarks
  (the druid circle and the Great Spires; the tunnel bazaar at the West Commonlands end); fog
  and sky values are estimated (no header on record).
- [x] **Everfrost, Greater Faydark, Lavastorm, Oasis, Plane of Hate, Plane of Growth** — narrow
  stretches, short laps, a waypoint on a hillside: all re-routed 2026-12-20 (above).
- [ ] **EQ-accurate inhabitants and off-track life, every zone** (docs/TRACK_GUIDE.md part B).
- [x] **Greater Faydark: the bats' wings** (user, 2026-11-24: "the wings on the bats and drakes
  are missing something") — the exporter dropped every face longer than half a model's height
  (a guard for a few player races' bad hip bones); a bat rests with its wings spread flat (3 tall,
  23 across), so most of its wing membranes went. Fixed at the source (`keep_faces`: half the
  model's largest extent); no player race changes. The same rule had cut the snakes (101 of 443
  faces), spiders, beetles, the Temple of Veeshan's dragons and Fear's DRU: all re-exported whole.
  Bats sized to a ~9-unit wingspan (they were EverQuest's full 23 once their wings showed).
- [x] **Greater Faydark** now has a flight of winged fay drakes from the Plane of Sky archive. The fairies at ground level still use the original fairy model.
- [x] **Flyover pop-in** (user, 2026-11-29): nothing beside the track pops in or out of view during
  the flyover or the race (fixed and checked on all 17 tracks: `game/tools/pop_check.mjs`).
- [x] **Each zone's own life** (user, 2026-11-29; built the same day, waiting for the user's drive):
  `life` in every track file (`game/src/life.js`, docs/TRACK_GUIDE.md B3b) - loopers (guards on
  their beat, beasts grazing, griffons and fairies overhead), workers and crafters (a dwarven smithy
  throwing sparks, woodcutters, miners, a fletcher, fishermen, a bard), onlookers who react to the
  karts (heads turning after a kart, cheering, waving, a merchant's fist shaken at one that cuts too
  close, cowering in Fear), a conflict per zone (sparring that ends differently every round, chases
  that turn about, haggling, Cazic-Thule's cultists surging round their fire) and scenes that tell a
  story (campfires, a pyre, a caravan, guards mustering, Mischief's tea party where everyone keeps
  changing seats); props are the zones' own objects (campfires, anvils, forges, wagons, hay, stocks,
  the pipe organ). Every track has one of each kind and its own mix (see the roster). An update
  budget (near / far / out of view), one draw per character (its pieces merged over one texture at
  load) and walks measured once keep it cheap. Measured on the RTX 3060 at 1080p (`perf_check.mjs`:
  15 s of racing on autopilot, clear weather, no frame cap; the build before this pass and this one
  run track by track, interleaved): every track faster - on average 223 → 374 fps, the 95th-percentile
  frame 7.3 → 3.4 ms, the 99th 10.8 → 4.0 ms - with ~8% more characters. Found on the way: every
  weapon and shield beside the track, and the props, were black (EverQuest's items carry no normals:
  the lighting failed) - fixed.
  - [ ] The user drives the tracks: can you tell the zone from the life alone?
- [x] **EverQuest's sky, 1:1** (user, 2026-11-29; built the same day, waiting for the user's look):
  diagnosed from the files and the client's measured values (docs/HOW_IT_WORKS.md, "The sky, the fog
  and the time of day") - EverQuest's own sky and cloud domes from `sky.wld`, drifting at the
  client's rates, coloured by the client's hourly horizon / pole colours; the sun and the moon on
  their own tracks at EverQuest's size, between the domes; fog by the client's hourly blend, and
  under a sky the colour of its horizon (as the Project 1999 client shows it); EverQuest's 72-minute
  day. Compared side by side with Project 1999 frames (North Karana at midday and at night,
  Butcherblock and Lavastorm at dusk, Fear, the Oasis, Faydark, Nektulos).
  - [ ] Greater Faydark's fog in Project 1999 frames is greener than its header value (230, 255,
    200): check the header the user's server sends.
  - [ ] Headers for North Karana, Butcherblock, the East Commonlands, Unrest, Erud's Crossing (none on
    record: estimated).
- [ ] **Life beside every track: a lived-in EverQuest world** (user, 2026-11-29: the scenery off the
  track is still very basic and does not look like a lived-in EverQuest world; improve it on all
  tracks, from what each zone is known for). Built 2026-11-29 on all 17 tracks, waiting for the
  user's drive:
  - [x] **Camps that play EverQuest** (every `fight` and `camp` scene): the party sits to rest
    (EverQuest's own sit, P02), casters get up to buff; the puller runs out to the monster where
    it spawns, hits it and runs back with it on his heels; the party stands and kills it (melee
    round it, nukes, the tank healed - EverQuest's spell effects); it dies (D05) and lies there,
    one kneels to loot (P05), they sit again; the corpse rots away and the monster pops again.
  - [x] **Raids at the zone-in** (the planes, Kael, the temple, Veeshan's Peak): rings of raiders
    resting and buffing; in Fear and Hate the corpses of a wipe, rezzed one by one by clerics.
  - [x] **Players running through the zone** beside the road (`travel`), some under Spirit of the
    Wolf, and trains: a newbie running from a pack of the zone's monsters.
  - [x] **The crowd cheers and waves** the karts by (S01 / S03): packed two deep along the start
    straight, and knots of onlookers round the lap; creatures beside the road turn on a kart that
    comes too close.
  - [x] **Seen from the road:** camps sit just past the wall and pull along the road (on a wide
    road the old scenes, 15-30 past the wall, were specks at racing speed).
  - [x] **Each zone's own people** (`people`): Nektulos' dark elves, trolls and ogres, Halas'
    barbarians, Butcherblock's dwarves and gnomes, Faydark's wood and half elves, Karana's humans
    and halflings, Erudites at the dock, raiders in plate in the planes; every race its own height.
  - [x] Each zone's signature scenes: the dock at Erud's Crossing (waiting for the boat), Lockjaw
    and the dervish camp in the Oasis, the orc camp in Butcherblock, Kael's giant trains, Karana's
    hill giant kited by a druid, Blackburrow's gnolls in Everfrost ...
  - [ ] The user drives the tracks and says whether it feels lived in.
- [ ] **Erud's Crossing — rebuilt round Kerra Isle at the water's edge** (user, 2026-11-28; built
  the same day, waiting for the user's drive). The 2026-11-24 shoreline pass still ran up on the
  island's slopes (the route followed the island's floor, up to ~40 above the sea), wound in and
  out, was narrow, and had Kerrans standing in the sea. Rebuilt at the source:
  - [x] **A beach at water level** (`beach`, `tools/export_gltf.py`): level sand 2.6 above the sea
    all round the island, from under the island's foot out past the road, then down into the
    water - part of the zone, in its own sand texture and scale. The dock and the stilt hut now
    stand on the beach beside the road.
  - [x] **A looping, gradual line** (`line: "spline"`): designed from the island's outline (a
    smoothed loop that keeps the road's inner wall clear of the island's foot, the dock and the
    hut), with broad sweeps on the west, south and north-east sides; no bend tighter than radius
    185 (a kart turns at ~50). Lap 4,960, 3 laps; the start on the north shore, racing west
    toward the setting sun past the sunken ship.
  - [x] **Wide:** 50 across the whole lap (5 kart lengths), plank kerbs; the island-rock wall on
    the island side only (no shortcut over the island), the sea side open, the water ~20 past the
    kerb. A kart that drives into the sea is fished out and put back on the road (`sea`).
  - [x] **The sea's own creatures** (from the zone's own models): sharks circling with their fins
    up, swordfish and schools of fish leaping clear with EverQuest's splash ring, mermaids at the
    surface watching the karts. The Kerrans only on the island side (`npcs3d` `side`), the
    village and campfire as before.
  - [x] **Dusk you can race in:** the zone has no baked light at all (the ambient is all of its
    light); at 18.5 the game's light was already night (the road ~7% bright). Now 18.0 - the sun
    on the sea's horizon, a pink sky - with the zone's ambient back at 0.6.
  - [ ] The user drives it: width, flow, the sea life, the dusk light.

### P4 — Racing feel

- [x] Give both human and CPU racers a way to pass without a spell. A clean draft charges in 0.8 seconds, gives 1.05 seconds of turbo and has a 5.5 second cooldown. The local HUD shows both charge and release. Tight bends reward grip and well-timed drift releases. Hard impacts and braking cut a turbo short.
- [x] Compare reproducible races on different road types with `node game/tools/balance_check.mjs`. Pass `solo=1` to check each of the 31 distinct setups. `node game/tools/drive_check.mjs cc=150` runs the full field with spells.

- [x] **Caster robes** (user, 2026-12-20): every playable race that can wear robes, male and female,
  gets "Caster" armors at racer select (Caster 1, 2, 3 ...), the patterned robes only (not the
  plain-coloured ones), as Humans have Monk; classic models only, never Luclin's → done in 0.3.2:
  EverQuest's classic robes are a robe body of the race's own (`<race>01`, in `global_chr.s3d`; the
  iksar's in `global4_chr.s3d`) in one of seven cloths (`clk04`–`clk10`, robes 10–16). Caster 1–6 are
  robes 10–15 (16 is plain white) for Human, Erudite, High Elf, Dark Elf and Gnome, both sexes; Iksar
  have one robe (Caster 1). Seated in a kart, a racer's robe is cut at the waist (its skirt lay flat
  across the kart and out past the front); all 62 checked from the front, side, three-quarter and
  close up. (A first look wrongly searched only the race-named textures and the Luclin archives.)
- [x] **Racers that drive differently** → done in 0.3.1 (`game/src/racers.js`, the archetypes at the
  numbers below; `kart.profile` multiplied in by the kart, never into TUNING; bumps by weight keep
  momentum; eight personalities driving the computer racers' lines, braking, passing, drifting,
  blocking and leaning, with a seeded rhythm each; a favourite spell per race saved for the right
  moment; the archetype and four bars on the racer select screen; online protocol 2, the profile from
  the racer's code on every machine; `game/test/racers.test.mjs`). The user plays it; tuning to follow.
  The original request: choosing a
  racer is cosmetic today, and the computer racers drive alike and bunch up. Wanted, built on what is
  there (no Nintendo content: EverQuest's races, karts and spells only):
  - four driving archetypes: balanced; heavy (top speed, weight; slow to accelerate and recover, heavy
    steering); quick (acceleration and recovery; less grip, less top speed); light (steering, grip, tight
    corners, drift control; lowest top speed and weight). Starting multipliers (to be tuned by tests):
    top speed 1.00 / 1.06 / 0.97 / 0.92, acceleration 1.00 / 0.88 / 1.18 / 1.10, steering 1.00 / 0.92 /
    0.96 / 1.14, grip 1.00 / 0.95 / 0.88 / 1.18, weight 1.00 / 1.30 / 0.92 / 0.78;
  - every one of the 49 racers mapped deliberately (male and female of a race the same; armor changes
    nothing; NPC racers too), in one place, the same on every machine (online: from the racer's code);
  - a profile per kart (not the shared tuning), composed with the engine class, the computer's skill and
    the rubber band without any of them overwriting it; the same for players and computer racers;
  - weight in collisions (mass-weighted pushes, stable, no invulnerability);
  - computer personalities (aggressive, defensive, technical, power, opportunist, drifter, careful,
    tactical): their own lines, braking, passing, drifting, defending, seeded; no synchronized blob;
    archetype and personality working together;
  - signature spells: each racer's own preferences and timing in the computer's spell decisions,
    without breaking the position-based balance or the player's spells;
  - the racer select screen shows the archetype and bars for speed, acceleration, handling and weight
    (armor does not change them; keyboard and controller still work);
  - every mode: single races, the campaign, split screen 2–4, online, computer-only;
  - tests: physics (acceleration, top speed, steering, grip, collisions, profile kept after hits and
    restarts, every engine class), roster, AI (distinct behavior, no blob, passing, finishing, rubber
    band not erasing differences, spell preferences); drive_check / session_check / online_check on tight
    and fast tracks.
- [x] **The music on the last lap** (user, 2026-12-20): the effect on the music when "Final lap"
  appears is unwanted → it was the song sped up 7% (and so pitched up): removed.
- [x] **Play-test 2026-11-24** (user), fixed at the source, waiting for the next drive:
  - *Controller like other kart racers:* the layout is the classic kart racer's (A drive, B brake,
    RB / RT drift, LB / LT / Y spell, Back rescue, Start pause); X brake was a duplicate of B and
    is now **look behind**. Options → Controls adds a **Triggers** layout (RT drive and LT brake,
    both pressure-sensitive; RB drift, LB / Y spell) and shows the bindings of the layout chosen.
  - *Start did not pause:* Start opened the pause menu and, in the same frame, counted as its OK,
    which pressed Resume. Now a menu ignores what is already held when it opens; Start again or
    B resumes. Checked with a scripted controller: Start pauses, Start resumes, B resumes.
  - *Stuck on the standings screen:* after a campaign race the results show one button
    (Standings), but the screen focused the first button, which is hidden in the campaign — A,
    Enter and Start pressed nothing. Now only the shown buttons count, and an A still held from
    driving over the line is not a press. Checked: a held A does nothing, a fresh A goes on.
  - *Look behind* (user): hold X (Q / C on the keyboard) — the camera cuts to in front of your
    kart looking back down the road, and cuts back when let go. Checked in a race.
  - *Engine classes* (user): 50cc (5% slower than before), 100cc (the game's pace until now),
    150cc (36% faster after the December play-test) — top speed and acceleration of every kart, the CPU racers' cornering and
    the spells' speeds with them. Chosen on their own screen straight after Single Race or
    Campaign, before the racer, as kart racers do it; kept for next time; a campaign keeps its
    class for the whole cup, and each cup has a trophy per class (100cc keeps the trophies won
    so far).
  - *Two karts touching slowed both* (user: two CPUs nose to tail dragged each other down and did
    nothing about it): every frame two karts touched, both lost 2% of their speed. Now a bump
    trades only the speed along the contact, as two equal karts would (a kart shunted from behind
    is pushed on); touching costs nothing. CPU racers now go round a kart just ahead that they
    are catching, on the side with room.
  - *Spin-out left you facing the wrong way* (user: after a Flame Bolt or Lightning you had to
    U-turn): a hit spun the kart at a fixed rate for the stun's length (~2¼ turns: anywhere).
    Now two whole turns that settle facing down the road, so the gas is all it takes; the camera
    holds the road's direction while the kart spins in front of it. Checked from three headings:
    each ended facing straight down the road.
  - *Ice Comet* (user: "find the Ice Comet particle effect and use it with another spell, add it
    to the random list"): a new spell gem. A comet of ice falls out of the sky onto the racer just
    ahead of you (the leader's falls on the racer behind) and spins them out; Invisibility lets
    it pass through. EverQuest's own Ice Comet effect (spell 732, effect 82: its cold swirl falls
    with the comet, its frost burst where it lands), its gem icon, and EverQuest's ice-crack sound.
    Mostly given to racers in the middle and at the back. Checked in a race: the racer ahead spun
    out as it landed.
- [x] CPU catch-up peaks at 14% on Journeyman. The target returns to neutral within 55 units of a player and fades on the final approach. Keep-right on shared roads now takes priority over passing or blocking.
- [x] **The controller, as a sixteen-bit kart racer had it** (user, 2026-12-20; built, waiting for the
  user's hands): A drives, B casts, X brakes, Y looks back, LB / RB hop and drift, Start, Back. The
  Triggers layout stays as the other choice. Dead zone, a curve that is gentle in the middle, the D-pad
  hard over. Every key and button can be changed in Options → Controls, for both layouts. A key
  tapped between two frames still counts.
- [x] **The camera** (user, 2026-12-20): its own piece (`game/src/camera.js`), tested: no jump, no
  wall between it and the kart, level through a spin-out. `ride_check.mjs` records its turning.
  A knock against a wall or a racer moves the kart, not the picture; under a low arch it draws in
  beforehand (it looks a third of a second ahead), and it cuts with a kart that Gate carries off.
  On a minute's ride on each of the 17 tracks: no jump on 15, one small one each in Fear and
  Hate (6-7 units in a frame); Hate's 29 sudden swings are down to 2.
  - [ ] The user drives: hairpins, long drifts, corridors (the Oasis and the Temple of Veeshan's
    corridors made the old camera jump).

### P5 — Stability
- [x] **Races that clean up after themselves** (2026-12-20): what a race makes is given back when it
  ends; race after race, nothing grows (`session_check.mjs`). A track whose files will not load says so
  and goes back to the menu.
- [x] **The Windows Setup** (user, 2026-12-20: "a normal install window" that asks for the EverQuest
  folder, checks the files are there and builds the game from them, "as easy as possible", looking like
  Kaia // ASCENT's): one `EverKart-Setup.exe` for everyone, with nothing of EverQuest's in it
  (Inno Setup's modern wizard; `tools/windows/`, built on Linux with Wine). It finds EverQuest where it
  usually is, says which files are missing from a wrong folder, then builds the game on the player's own
  computer with a moving progress bar (its own Python, FluidSynth and soundfont inside: nothing else to
  install). No administrator needed. Run again, it remembers the folder and builds only what changed. The
  icon is the project's own (a sword on a chequered shield on a kart wheel). It replaces `install.bat`.
  - [ ] **Once on a real Windows PC:** how the pages look there, the graphics driver, a controller, the
    SmartScreen notice (the setup is not signed; signing needs a paid certificate).
- [x] **`Install EverKart.exe` in the main folder** (user, 2026-12-20): with the icon, for a player who
  downloads the project as a ZIP. GitHub takes no file over 100 MB in a repository and the Setup is about
  190 MB, so this one is small (3 MB; Inno Setup, `tools/windows/install-everkart.iss`, built by
  `tools/windows/build.sh`): it downloads the latest release's `EverKart-Setup.exe`, checks it against the
  release's `EverKart-Setup.exe.sha256`, and starts it. A release's two files have fixed names now, so it
  never needs changing. Tested under Wine (`build.sh --test`: from a pretend GitHub on this machine, over
  an install). It works once a release with the Setup is published.
  - The Setup itself cannot get under 100 MB: Electron for Windows is about 300 MB of it before
    compression. Trimmed what the game does not need: Electron's own words in 54 other languages
    (`electronLanguages`). The build's Python packages (numpy, scipy, Pillow, matplotlib) are all used.
- [x] **Updates with one button** (user, 2026-12-20: "a popup, click a button and download whatever is
  new and rebuild"): the game looks at GitHub's latest release when it starts. If it is newer, a window in
  the menus' style says what is new; *Update now* downloads the Setup, checks it is the file GitHub
  describes, runs it without questions (it knows the EverQuest folder), builds what changed and starts the
  game again. On Linux it shows where the new version is. Options → Video → New versions turns it off.
  - [ ] Tried for real once the first release with a Setup is published.
- [x] **The build, faster and lighter** (2026-12-20, for the Setup): every step remembers what it was made
  from and is done again only when that changed; tracks are built side by side. A whole build: 9 ¾ minutes
  → 3 ¼ here, 1.5 GB less on disk. FFmpeg is no longer needed.
- [ ] **Hard lock / crash** reported by the user — play the new build, send the newest log
  (`~/.config/EverKart/logs/`). The zone's road-shaping now keeps ~2.4x fewer triangles,
  which may have been part of it.

### P7 — Multiplayer (user, 2026-11-24 and 2026-12-20): split screen and online
How it works, what it costs (nothing) and what cannot be promised: **docs/MULTIPLAYER.md**.
- [x] **Groundwork** (2026-12-20): seats, views, a race without a page reload, fixed steps, one seed.
- [x] **Split screen, two to four players** (2026-12-20): joining, a racer each, the race, the results.
  - [ ] The user plays it with two controllers.
  - [x] Speed, measured on the user's graphics card at 1920 x 1080 (`perf_check.mjs`; frames a second):

    | Views | North Karana | Veeshan's Peak | Plane of Hate | Slowest 1 % of frames |
    |---|---|---|---|---|
    | 1 | 224 | 240 | 199 | 8-16 ms |
    | 2 | 177 | 145 | 118 | 12-17 ms |
    | 3 | 134 | 119 | 97 | 15-28 ms |
    | 4 | 102 | 86 | 77 | 25-33 ms |

    Above 60 everywhere; with four views a slow frame now and then drops to about 30.
  - [x] Three players: the spare quarter of the screen is the course map, with everyone on it.
- [x] **Online rooms, up to eight** (2026-12-20): host, join by address on one network, or by an invitation
  and its reply over any chat; the room (names, pings, ready, track, class, laps, rivals); spells, finish
  order, players leaving; only tracks that are the same for everyone. No server, no account, no cost.
  Checked between two browsers on one machine; three machines over a pretend bad network agree to the
  millisecond.
  - [ ] **On real networks:** two computers at home, then two homes. Nothing has been tried beyond one
    machine yet.
- [ ] Split-screen players in an online race; online cups; a vote for the next track; split-screen
  campaign.
- [x] **The public room list** (user, 2026-12-20: wanted; built the same day, `lobby/`): *Who can join* →
  *Everyone* puts a room on the list; others pick it and knock. Free to run and cannot run up a
  bill; no address is kept or shown; a host can take a player out, for good. Rooms are private until
  opened. Checked on one machine with Cloudflare's own runtime and two browsers (`lobby_check.mjs`).
  - [x] **Put up on the user's Cloudflare account** (2026-12-20). Checked there with two browsers on this
    machine: found, joined, raced, shown out, gone with its host (`LOBBY=https://...` with `lobby_check.mjs`).
  - [ ] **A race between two homes** through it: only that shows how often two routers refuse each other.
  - [x] **The public rooms on the Online screen itself** (user, 2026-12-20: "Public races" was confusing;
    the rooms should already be listed on the right, one click to join): the Online screen lists them on the
    right, read every five seconds; ◀ ▶ moves between the two sides. *Host a public race* puts one there
    straight away; *Host a private race* is for invitations and the local network.
    - [ ] The user tries it.

### P6 — Later
- [ ] Ambient: zone emitters (`<zone>.emt`, `EnvEmitterEffects/`), zone sound effects.
- [ ] More spells as items (`ITEM_SPELLS` in `tools/export_spellfx.py`).
- [x] **Licence for the code:** MIT (user, 2026-12-20; `LICENSE`). It covers nothing of EverQuest's: builds
  stay private whatever the code's licence.

---

## 5. Feedback log (what the user said, and what was done)

### 2026-12-21 — passing, engine classes and trackside staging

- Play-testing flagged a static pack, a small step up to 150cc and too few ways to pass without a spell. The 150cc engine multiplier rose from 1.12 to 1.36. Launch, speed carried through turns, steering and recovery now reflect each setup. Rivals take different approaches to bends and sometimes run wide. Difficulty still controls their pace and assistance.
- In 12 seeded one-lap runs on North Karana, Unrest, Erud’s Crossing and Plane of Sky at 150cc, passes across the field rose from 183 to 701. The full-skill reference driver made 83 passes and was passed 37 times, previously 58 and 2. These runs disable items, skip the first five seconds, require a lead of eight units to change hands and ignore passes within two seconds of a reported impact or rescue for either kart. Driving feel still needs human judgment.
- Sky’s native imp animation stretched its neck and twisted the wings. The same red imp from the Plane of Fear now supplies the model and animations. Removed the windmill court, staged the island patrols in view and separated flyers by phase, altitude and radius. The same spacing, visibility and route checks apply across all 18 courses. `node game/tools/sight_check.mjs` flags hidden and crowded actors for review. A scene shown in the intro or a swimmer between leaps may be absent from a sampled lap.

### 2026-12-21 — camera, flicker, Plane of Sky and a replacement trailer

- The user saw the racer slide sideways after the flyover changes and wanted a higher view of the road. Removed the independent horizontal aim and the second layer of horizontal lag. The chase camera sits 12 units up and 15 behind, with extra height for tall drivers. The intro still ends on the actual chase view.
- The user saw the Wood Elf kart, robes and dragon scenery flicker in the trailer. Repeated drawing of a frozen scene reproduced missing surfaces with multisampling on ANGLE and NVIDIA. With it disabled, the kart, robe, dragon and Sky checks each returned 120 matching frames.
- The user asked for a climb through the islands with a translucent racing surface, inhabitants from the [Plane of Sky guide](https://www.p99.funcamp.net/Plane_of_Sky), and the new course featured in a standalone trailer after the game changes. Positions were chosen on the original geometry for visibility from the road. The course visits the eight principal islands and passes Noble Island.
- The rebuilt desktop app loads Sky and drives from the grid. Split-screen restart and controller checks passed. Two local browsers completed the online race, spell, results, disconnect and rejoin checks.
- The fresh 3,170-frame trailer opens above the islands and returns for the final climb. Its stereo mix changes from the Veeshan’s Peak arrangement to Sky’s at 32 seconds. The MP4, thumbnail and upload description are in the local `work/YouTube/` folder.
- All 288 drivers finished across two starts per course, with no rescues. The fixed-step Sky drive reported no camera jumps. The road scan found no protrusions, folds or sudden changes of grade on Sky.

### 2026-12-20 — local gameplay and trailer pass

- The user wanted distinct racers with closer performance, recognizable landmarks, livelier
  groups, the correct cyclops, water and sea life beside Erud’s Crossing, and new music.
  The local build includes those changes. North Karana and Erud’s Crossing got route or
  terrain changes. All courses use the shared camera, NPC and music changes.
- The user asked for reproducible armor, weapons and fighting styles across jobs and zones.
  The scene dresser now assigns whole outfits. Checked sockets, animation samples and race
  screenshots, including the Barbarian shield and wizard staff corrections.
- The user asked for scenic views followed by a pass over the field and a settled chase lens
  before countdown. Compared the chase view on North Karana, Plane of Hate and Temple of
  Veeshan. Added deterministic measurements and grid transition tests.
- The user requested a fresh uploadable trailer. Recorded new footage with
  `game/tools/film.mjs` and made a 46-second MP4, thumbnail and video description locally
  in `work/YouTube/`. The video has not been posted.

### 2026-12-20 — play-test of 0.3.0
- The release is to be on GitHub → v0.3.0 published (the Setup and its fingerprint).
- Everfrost: cyclops heads on the ice giants; a flyover run through the zone wall, an ice giant fighting
  a player high on the wall → P3.
- Plane of Fear: the dracolich floats, should be one and bigger → P3.
- Plane of Hate: too many tight turns, too narrow in places → P3.
- The music does something odd when "Final lap" appears; the user does not like it → P4.
- Race intros: higher views that preview the course; a run past a flock of griffins → P3.
- Lavastorm's sky must always be red → P3.
- Life beside the track: better, still stiff in places, people too close together; walking, trains and
  standing groups to review; the group pull-and-fight is good → P3.
- Erud's Crossing: a brown triangle in the boat; some mermaids should move; the leaping fish and the
  shark are the standard to aim for → P3.
- After those: racers that drive differently (four archetypes, the whole roster mapped, weight in
  collisions, computer personalities, signature spells, stats on the racer select screen, every mode,
  with tests) → P4, "Racers that drive differently" (done in 0.3.1).
- Every playable race that can wear robes, male and female, should have "Caster" options at racer
  select (Caster 1, 2, 3 ...), using the patterned robes, not the plain-coloured ones, as Humans have
  Monk → P4, "Caster robes". Then a release, so Windows players get all the fixes (0.3.1).
- The robes are classic EverQuest's (in the classic models' own files), never Luclin's models or
  robes; seated in the kart the top half must look right, the bottom left out if it would show
  through the kart → done in 0.3.2 (P4, "Caster robes").

### 2026-12-20 — the Setup, updates, the music, the Online screen, the trailer
- Do players have to install anything, or just download the new build and run it? → answered: one Setup
  for Windows from now on (P5).
- Patching: a popup when there is something new on GitHub, one button to download and rebuild → P5,
  "Updates with one button".
- Merge everything into main; one branch is preferred → done (everything is on `main`, the other branches
  deleted).
- A trailer, and patch notes to paste into the EverKart thread on the Project 1999 forum → made (not in the
  repository: the video is the user's to upload).
- The installer: a normal install window that asks for the EverQuest folder, checks the files and builds
  the game, as easy as possible, looking like Kaia // ASCENT's → P5, "The Windows Setup".
- No menu music: use DJ NeoBitz's Kelethin remix (credited) in every menu until a track's own music starts
  → done.
- The 16-bit music sounds bad for a kart racer: switch to DJ NeoBitz's EverQuest remixes, cut out of his
  mixes and matched to the tracks; tracks without one play EverQuest's own; *16-bit* becomes *DJ NeoBitz*
  in Options, and the default → done, as a first cut (the user may cut the songs by hand later):
  North Karana (The Plains of Karana), East Commonlands (Freeport), Erud's Crossing (Sea Theme), Greater
  Faydark (Kelethin v2), Plane of Growth (Felwithe), Plane of Mischief (Rivervale); `tools/soundtrack.py`.
  - [ ] The user listens: the loop points (each song plays its intro once, then a loop of its middle).
- Online: "Public races" is confusing; list the public rooms on the right of the Online screen, one click
  to join → P7, done.
- The Windows installer should be an .exe with the icon in the project's main folder, so a player who is
  not good with computers can install EverKart right after downloading the project as a ZIP → P5, "Install
  EverKart.exe in the main folder" (the full Setup is 194 MB and GitHub refuses files over 100 MB in a
  repository: the one in the main folder is a small one that downloads the Setup from the release page).
- "GitHub only allows 100 MB: can the installer be smaller?" → the 100 MB limit is for files in the
  repository; a release's files may be up to 2 GB. The big Setup goes on the release page, the 3 MB
  `Install EverKart.exe` in the main folder fetches it → P5, done.
- The trailer's working file in `~/Videos/EverKart/.trailer-*/` did not play: that was the unfinished,
  silent video still being written, and the render had stopped at the eighth shot (the browser ran out of
  memory) → `game/tools/trailer.mjs` films each shot in a browser of its own and joins them; done
  (`~/Videos/EverKart/EverKart-0.3.0-trailer.mp4`, 61 s).
- Play-test (screenshots): in Kael, people beside the track bunched up, standing inside each other; Kael's
  giants' heads spinning in circles; something wrong in the Temple of Veeshan → P3, "Bunched people,
  spinning heads".

### 2026-12-20 — after the review
- The MIT licence → `LICENSE`, README, package files.
- A public room list → built, and up on the user's Cloudflare account (P7).
- A Windows installer with icons for the .exe, and make it look nice → P5, "The Windows installer".

### 2026-12-20 — a full review: correctness first, then the world, the controls, the music, multiplayer
- Do not trust what is ticked off: check it → every track exported, driven and looked at again; what was
  found is in P1-P7 under this date.
- A failed route must never become a road → P3, "Route safety".
- Review every track's route, width, smoothness, walls → P3, "Eight laps on better ground".
- Plane of Hate through its larger architecture, the Church and broad halls → a new lap (P3).
- Every zone's life checked against EverQuest, seen from the road at speed → scenes moved to where a
  racer sees them (Lavastorm's goblin tents, Fear's golem raid out of the fire's glare, Kael's prisoners,
  the militia's fight, the group resting before the peak); Butcherblock's chessboard and docks.
- Nothing on the road, nothing sunk in the ground → two faults found at their source and fixed for every
  track. *Sunk:* creatures were stood on their feet in the pose they were built in, but EverQuest's clips
  hold many of them lower: orcs by 18 % of their height, dragons 16 %, dwarves 11 %, wolves a third,
  lions half, crocodiles and snakes entirely. Now each clip is raised by as much as it sinks
  (`tools/export_npcs.py`, with tests). *On the road:* Lockjaw was 136 units long, his tail across the
  Oasis road; he and the other crocodiles are sized by their length now, and `npc_check.mjs` measures
  every creature's whole body against the road.
- The camera must not jump (found by measuring, not by the user) → it jumped 9 units under the arch at
  the Temple of Veeshan's steps, shook when a kart rubbed a wall, and flew through the zone after a kart
  that cast Gate. Now it draws in before an arch, takes a knock softly, and cuts with Gate (P4).
- Gates and arches → the road goes right up to the posts; Hate's narrowest is 17 across (it was 12): its
  line cut the corner of the church square's arch and now goes through the middle.
- The road must never be pinched → the last pinches (Mischief 834 and 934, 10 across in an open meadow;
  East Commonlands 1303; Fear; Faydark) were trees: the width was measured with trees standing that
  the next step takes off the road. One rule decides now, used by both steps (`export_gltf.comes_off`): wider at
  some 840 points on twelve tracks, narrower nowhere.
- A route must not change by itself → Plane of Growth's did at every build (it was planned on the zone
  already cleared for its own last route); now planned like all the others.
- People beside the track should not be copies of each other → a class, weapons and armor for each, no
  pair alike side by side until every combination has been used (`game/src/loadout.js`).
- Camera and driving feel: measure, then improve → P4.
- The controller like the Super Nintendo's kart racer, on an Xbox 360 pad → P4.
- A retro soundtrack that keeps each zone's tune, with clean licences → Options → Audio → Soundtrack:
  every sound made by the project's own code (docs/HOW_IT_WORKS.md). The two videos given as references are other
  people's remixes: nothing was taken from them.
- Multiplayer at no running cost → P7.
- Tests and a workflow → `npm test`, `.github/workflows/tests.yml`.
- Nothing to be committed or pushed until the user says so.

### 2026-11-29 — "a living, breathing EverQuest world": pop-in, life per zone, the sky
- (All three done the same day - see P3; waiting for the user's drive.)
- During the pre-race flyover, people and creatures beside the track popped in and out of view as
  the camera moved → fixed (P3, "Flyover pop-in"): the culling used the camera's previous frame
  (lookAt leaves the matrices a frame behind - every cut of the flyover hid the new view's NPCs for
  a frame) and a fixed 1100-unit range (dragons and giants popped at it in zones that see further);
  travellers appeared and vanished at the ends of their stretch, monsters respawned and corpses
  vanished in view. Now: this frame's view, drawn out to the fog's far edge, and everything that
  appears, vanishes, respawns or resets does it only out of sight; every shader and texture is on
  the GPU before the intro starts. Checked on all 17 tracks (`game/tools/pop_check.mjs`, intro and
  20 s of racing): 0 pops (Veeshan's Peak had 29, North Karana 16).
- The life beside the track should differ zone by zone - a player should know the zone from the
  life alone: loopers, workers and crafters, spectators who react to the karts, a conflict scene
  per zone, scenes that tell a story; a cheap update budget so it costs no frame rate → P3, "Each
  zone's own life".
- The sky, weather, clouds and time of day are not a 1:1 match with EverQuest: diagnose from the
  files first, then fix, with side-by-side evidence → P3, "EverQuest's sky, 1:1".

### 2026-11-29 — "the npc scenery off track is still very basic"
- The life beside the tracks still looks basic, not like a lived-in EverQuest world: improve it on
  every track, taking inspiration from what each zone is known for → camps that pull, fight, loot
  and rest; raids at the zone-in (rezzing after a wipe in Fear and Hate); players running
  through the zone and trains; the crowd cheering; each zone's own races; signature scenes per
  zone; the crowd packed along the start and round the lap; scenes moved up to the road's wall
  (P3, "Life beside every track"). Built the same day, waiting for the user's drive.

### 2026-11-28 — "Kerra Island needs to be rebuilt"
- The course was too windy: it should loop round gradually → a smooth loop designed from the
  island's outline, broad sweeps, no bend under radius 185 (P3).
- It ran too high, up in the island's interior: it should be at water level round the island's
  edge, on sand added round the island → a beach built into the zone at water level, the whole
  lap on it (P3).
- The track should be 3-5 kart lengths wide, like the other tracks → 50 across everywhere (P3).
- Kerrans were standing in the water where there should be mermaids, sharks and other sea life
  → sharks, swordfish, fish and mermaids from the zone's own models; Kerrans on the island side
  only (P3).
- A beach course like the classic kart racers' island tracks: no hills, a sandy track round the
  outer edge of the island → the design above.

### 2026-11-24 — multiplayer; controller, look behind, classes; bumps, spin-outs; bats; a new track
- "Add to the roadmap and explore how to handle multiplayer: local up to 4 players each with a
  quarter of the screen like Mario Kart 64, and online multiplayer with lobby hosting and some
  netcode, P2P or server-side, whatever we have to do" → explored and written up:
  docs/MULTIPLAYER.md, P7. Split screen: one renderer drawing each player's view in its quarter;
  measured that creatures, not the zone, are what four views would multiply. Online: peer to
  peer around the host (a game server would need EverQuest data, which the project never hosts),
  WebRTC, a small lobby service; each machine drives its own kart with no input delay. One
  decision for the user: where the lobby service runs.
- "We need a look behind button so you can see the other racers behind you" → done (X / Q).
- "The wings on the bats and drakes in Greater Faydark are missing something, the model isn't
  done right, faerie drakes" → the bats: an exporter rule cut their wings (and parts of snakes,
  spiders, beetles, dragons on other tracks); fixed at the source. The fairies have no wings in
  EverQuest's own model: asked which creature was meant.
- "Check the gamepad controls, not sure it's set up like other karting games; I can't proceed past
  the standings screen by pressing anything; Start doesn't pause" → all three fixed (P4).
- "AI racer problem: when two karts are touching it slows both down - two NPCs connected nose to
  tail slowing each other and not minding" → bumps trade speed only on a real collision; CPU
  racers pass (P4).
- "We need CC speed classes: the current speed the middle one, one 5% slower, one 10-15% faster;
  pick it at the campaign or single race select, where it belongs as in Mario Kart" → 50cc /
  100cc / 150cc (+12%), its own screen after choosing the mode (P4).
- "Another track: Odus Crossing, the small island; the course sand going around the edge of the
  zone geometry" → P3 (Erud's Crossing, from the user's Project 1999 files).
- "I played it: move lower down by the shoreline, keep the ocean on the right, remove the walls
  boxing in both sides, smooth the corners, and use the dusk starry sky" → Erud's Crossing
  shoreline/dusk pass (P3): lower beach contour, open seaward edge, landward island-rock wall,
  larger corner radius and fixed late dusk. Geometry export and play-test remain.
- "After that, review every track for balance and rough spots; long straights are boring, use
  flowing F1-style bends with a few e-brake-hop corners. Plane of Hate needs the major overhaul:
  retain its speed, reveal the church and broad halls, avoid tight city streets" → P3 full-track
  handling review, with Plane of Hate first.
- "When a spell like Lightning or Flame Bolt hits you, the spin ends with you facing the wrong
  way; you should end up facing the right way so you can just gas it" → done (P4).
- "Look for the Ice Comet particle effect and use it with another spell to add to the random list"
  → Ice Comet, a new spell gem: falls on the racer ahead (P4).
- "Build the AppImage so I can test all the new things, and commit and push everything to GitHub"
  → done.

### 2026-11-23 — play-test: narrow spots, item boxes, Everfrost's grid, skies, weather
- "Some tracks are still too narrow in spots - check Everfrost, Nektulos Forest, Oasis; the track
  should never randomly narrow to only one kart wide" → fixed at the source, every track: the
  road is never under ~20 across where the ground allows it (a side the easing cut back for a
  narrow spot nearby gets its room back; a side with room makes up for one without, eased in
  and out); the road's bed now fills up to 20 (an embankment along a ridge or across a slope -
  Everfrost's ridge roads); the width measure reads the zone's own ground where the planner
  holds none (Oasis's dunes, steeper than the planner drives) and finds floor up to 20 from a
  line smoothed onto a slope. Everfrost's narrowest spots went from ~4 across to 14-19, Oasis's
  dune neck from 4 to full width, Nektulos 815 from 10 to ~20. Left: Nektulos ~521 runs through
  a structure (route change).
- "The power-up squares are sometimes under the track or too high above it" → fixed: each box
  sits on the road's own surface where it stands (the road query), spread across the road's real
  width on each side; its bob no longer drifts.
- "Everfrost starts some racers off the track" → fixed for every track: each grid slot is kept
  inside the road as built at its point.
- "The sky is still wrong in some zones" → fixed from EverQuest's own sky.wld: each zone shows
  the sky its header names (sky 0 - Faydark, Everfrost, Nektulos, Growth - is no dome: the fog
  colour is the sky, as in EverQuest; Lavastorm's invented red sky is gone: its header gives the
  normal sky), each texture projected flat across a shallow dome at EverQuest's tiling (it was
  wrapped round a sphere 6-8 times: small repeating clouds, streaks at the horizon).
- "Add rain to randomly happen, and other weather effects from the game" → done: rain (streaks,
  EverQuest's splash rings, a grey overcast, the fog closing in, lightning and thunder in a storm)
  in Faydark, Nektulos, Unrest, Butcherblock, the Karanas, the Commonlands and Growth; snow
  (EverQuest's snowflake) in Everfrost; rolled at random each race (Options → Racing → Weather:
  changing, always, clear skies).
- "Creatures that roam onto the track clip under the road; they should be on top of it if they
  are on the track at all - which I don't think they should be, and they are in many tracks" →
  fixed: every creature, fight and crowd is placed past the road's real edge (its own width each
  side, kerbs and walls) and patrols turn back at it; checked on nine tracks: none on the road at
  the start or after 20 s of racing (Phara Dar at Veeshan's Peak's finish stands at the road's
  end by design).
- "The stuff going on off track is still way too generic, boring and repetitive" → first pass:
  the roadside fights are now matchups against the zone's own creatures (Faydark: orcs, wolves,
  bats ...; one on one, two adventurers on one, one against two), at most 16 a track instead of
  up to 40 copies of one fight; walkers keep their own beat along the road (15-60 units, not all
  pacing 9). Still to do: each zone's own scenes (camps, merchants, travellers, its landmarks).
- "The creatures need to be equipped better: more armor, different weapons, etc." → done for
  the adventurers: ~90 of EverQuest's held items (gequip.s3d, sorted by their textures into
  one-handers, two-handers, staves and shields), each fighter armed at random for a style its
  race favours; every fighter race also in leather, chain and plate (two sets per race on each
  track, besides the track's own). The troll adventurers of the Commonlands were missing (no
  model was exported): added.
- "About 20% of the weekly quota left: make getting the repo up on GitHub the priority, plus the
  fixes in progress" → the repository published (github.com/Ekco-S64QTN6/EverKart) with the
  road-width fixes; the rest of this list is next.

### 2026-11-23 — "Let's ditch Crushbone for Karanas and Commonlands"
- Asked to choose for Crushbone (a boardwalk along the moat, or replace the zone) → replace it.
  Crushbone removed from the game, the build, the cups and the docs; a North Karana track and
  an East Commonlands track are being built in its place (P3).

### 2026-11-22 — "Veeshan's Peak still has random parts of the track screwed up"
- "In Hoshkar's lair on the way out you can see through the floor into lava while merging back"
  → the road to the ring stopped short of the ring's curved edge (a lava wedge between them).
  Fixed: its last cross-section runs on into the ring's band under the ring's road.
- "Going left at the bridge the track randomly narrows - I guess because an NPC is standing
  there on the right, but it's narrow on the left instead of extending all the way to the
  cavern wall ... same with all zones if they have this same logic" → not the NPC (NPCs never
  shape the road): the cavern wall was beyond the 48 the walls were measured to, so that side
  was capped as open ground, and an S-bend in the racing line jogged the 36-wide edge. Fixed for
  every track: walls measured to 60, a side reaches its wall (up to 46), the line's bends rounded
  to 50, cross-sections square to a smoothed heading, edges smoothed in the world and never
  folding; the floor measure stops at walls (posts) only and steps over sampling gaps and low
  branches (Nektulos, Fear, Oasis, Everfrost, Lavastorm, Growth, Crushbone all had long
  stretches squeezed to a 4-wide road by it).
  Then, in the deep review (all tracks): the floor measure now finds walls exactly (every wall
  face of the zone to a unit, at kart height - a tree trunk no longer closes the 4-unit cell
  under the line, which had pinned Faydark, Oasis, Everfrost and others to a 2-wide road), counts
  all floor the zone has (also beside lava and under a low branch), ignores one stray sample,
  and lets the road take in a low dais or kerb beside the line (the Temple of Veeshan's raised
  floors had pinched its road to 2 in five places; none left). On hillsides the road is now a
  shelf cut into the slope (the side rays had taken any rising ground for a wall: Lavastorm's
  narrow points 360 → 159). Placed objects stop the road whatever their slope (Oasis's bandit
  tent had stood across half the widened road). A two-kart minimum that never did anything was
  removed; a "centre the line" pass was tried and deleted (it made lines wiggle).
  `game/tools/width_stages.mjs` shows why any stretch is the width it is.

### 2026-11-22 — the pillow room aisle; the next steps
- Narrow aisle between the pillow room's platforms → the user chose a raised bridge.
- "After that do a full deep review of each current track making sure it's up to our standards
  now, then look for other zones that would make good tracks and start working on those." → P3.

### 2026-11-22 — play-test of the 08:30 build
- "Parts of the Veeshan's Peak track get very narrow for no reason."
- "I randomly locked up and crashed."
- "The rubber banding isn't working: I was able to get 1st place and just stay way ahead of the
  other racers the entire time, making it very boring. Rubber banding is a well-known thing in
  all kart racing games."
- "The models' faces / arms / legs are weird for some racers, and their position sitting in
  the cart is weird."

### 2026-11-22 — the front end; the GitHub repository
- "A more professional game studio designed start screen, with options menu, campaign setting,
  character select." Character select: not a wall of slots but one rotating row — hold left or
  right to cycle to new models — so the list can be as big as possible; every character must
  animate correctly, sit in the kart correctly, face the right way up and look the right way.
  → P2. The droppable-gear idea is dropped from the roadmap.
- "Stage select screen being better designed as well; the whole game's style could be improved,
  from settings to campaign to character select to level select - all the menus outside of
  actually playing." → P2 (one style for every screen outside the race).
- GitHub repository set-up: .gitignore, one clearly named folder for the player's EverQuest
  files, a Linux install and a Windows installer, a proper README → done (see README, docs/INSTALL.md).

### 2026-11-22 — "update the AppImage so I can test"; "continue fixing the state of the project"
- Hoshkar's roundabout (in and out on one very wide road, a ring round his island on its own
  raised deck, no kerb lines running into each other) → built; the whole out-and-back stretch
  is one road; the mouth paved.
- Dragons facing the right way, Phara Dar head-on at the finish → `face` / `face_at`; breath
  from the centre of the mouth, out along the snout → found from the model's jaw and snout.
- Found on the way, fixed at the source: the road was squeezed to its minimum wherever another
  stretch ran nearby (forks, the road's own bends) → each edge now goes to its own wall; a fork
  is one paved junction; kinks in the line (a 24° turn in 12 units at the pit ramp) were missed
  by the corner rounding → bends measured at every scale; kerbs ran across other roads → left
  out there; road textures met with seams → laid in the zone's coordinates.
- Intro → rebuilt as a flyover + crane move (§3).

### 2026-11-21 — "every aspect is half done with bugs"
- Texture dirt and overlap on every track; Crushbone huts in the track, broken geometry;
  Veeshan's Peak far below the bar → rebuilt along the user's map (point to point, Hoshkar's
  roundabout, the pillow room, Phara Dar). Planner fixes found on the way: long ramps had
  holes in the floor grid; routes cut corners between blocked cells; architecture was cleared
  or driven through; non-solid lava was driven under; a hidden plane could win the floor vote.
- "A karting game needs a defined track, a smooth surface, rubber banding" — the bare-zone-
  floor experiment and the generic split-rail fences were rejected ("random fences not even
  connected", "weekend game jam"); replaced by the track surface in §3.
- Start bug: sitting still at the start, a thud and a jump every ~6 s (the "stuck" rescue
  applied to the player) → fixed. Camera popping in and out at the back of the grid (the
  camera snapped to walls and back) → fixed: it pulls in at once and eases out; VP's grid moved
  off the zone-in pedestal.
- Rubber banding → added. Intro: no scene captions, camera further back, skip works (Start
  used to pause) → done; the intro as a whole is still not good enough (P1).
- Characters properly equipped → EQ weapons and shields on the hand bones, fight styles.
  Model animations wrong → monsters had no attack clips of their own exported; fixed.
  Oasis crocodiles not shown → they could not attack; fixed, to be checked.
- Monk training racnar ran in circles through a wall → now runs a planned route down a hall.
- Log file for crashes → every desktop session writes one. Hard lock → open (P5).
- GitHub prep → `Everquest/` folder for the player's EverQuest files, tools read from it;
  no EQ data, generated data or prototype leftovers in the repository.
- Gear progression via EQ's inventory window → idea recorded; dropped by the user 2026-11-22.
- Process: the user plays the packaged app — today's fixes did not reach them for hours because
  the app was not rebuilt. Now: rebuild before handing over (CLAUDE.md).

### 2026-11-16 — first play-test (done)
Smooth road bed instead of a copy of the ground; upside-down BMP textures; zone brightness,
fog and view distance from the zone headers; Plane of Growth intro; Temple of Veeshan's
dragons (colours, breath); Plane of Hate route; CPU racers (speed, braking, drifting, spell
use); race intro (grid, zone scenes); animated textures; readable spell effects; Crushbone and
Unrest tracks; music for zones without their own; drift input buffering; Lavastorm and
Crushbone routes; stable routes; EQ sound effects; menus for 14 tracks; NPCs kept off the road.

---

## 6. Technical notes

- **Axes:** EQ is x east, y north, z up; the game is y up: (x, y, z) → (x, z, −y). EQ map
  files (Brewall) store points as (−y, −x, z) of the world.
- **Units:** EQ units throughout (a human is ~6 tall). Kart top speed ~80 units/s.
- **Lighting:** zones carry baked light in vertex colours; the game draws them unlit as
  `ambient + vertex colour × gain` (`ZONE_LOOK` in `game/src/world.js`). Karts and NPCs:
  ambient + hemisphere light. The road takes the zone's light under each point.
- **Collision:** the zone's visible solid polygons + invisible walls, the road and kerbs;
  foliage and passable polygons excluded. BVH raycasts (three-mesh-bvh).
- **Routes** (`tools/navgrid.py`, `tools/export_track.py`): the floor on a 4-unit grid
  (multiple levels); a cell is blocked where walls reach kart height, the ceiling is low, an
  architecture object stands (arch legs, columns, frames, statues, beds — their footprints),
  or the floor lies under lava / water (avoid textures; except a `plan_over_box` causeway).
  Steps up to 7 (or `step_up`), drops to 12; no diagonal moves past blocked corners. A*
  between waypoints prefers corridor centres; waypoints snap to the connected floor most of
  them share (ties: the upper floor — Oasis's hidden plane at z −262 loses). A course on open
  ground can skip routing (`line: "spline"`: the waypoints are the line). Open courses run
  start to finish; where the course comes back along a road it already took, each direction
  keeps right (two lanes).
- **Track surface** (`game/src/course.js`, `roadbed.js`): road bed = a straight cross-section
  (≤ 0.12 banking) fitted to the ground, smoothed along the track; road ribbon 0.3 above it,
  kerbs 0.35 higher, walls 2.6 high; the zone's ground under the road and kerbs is cut / filled
  to 0.7 below the bed (anything with something beneath it — roofs, platforms, arches — is
  left alone beside the road); triangles stay split only where they moved.
- **Characters:** skeletons posed from any frame; borrowed animations keep the borrower's
  bone lengths; a model missing clips borrows them per clip from one with the same bones.
  EQ animation codes: C01 kick … C11 round kick, T04–T06 casting (T06 dragon breath),
  T07–T09 monk strikes, L01 walk, L02 run, P01 stand, O01 fidget, P03 shuffle.
- **Spell effects:** `spellsnew.eff` 268-byte records; `spellsnew.edd` 416-byte emitters
  (layout per OpenEQ's notes).
- **Music:** XMI → MIDI (60 PPQN at 120 bpm) → FluidSynth + FluidR3_GM.

---

## 7. Track roster

| # | Zone | Course | Inhabitants | Music |
|---|---|---|---|---|
| 1 | Temple of Veeshan (NW wing) | lap: corridors and octagon junctions | dragons, drakes, wurms; a raid at the zone-in, a wurm raid, a group camping drakes; the raid forming up, clerics buffing the tank, a bard playing | `templeveeshan_1` |
| 2 | Kael Drakkel | lap: outer ring and the raised arena | Kael giants, ice wolves; a raid at the zone-in, a Kael train, camps on Tormax's giants and dire wolves; giants at attention, Coldain prisoners, a giant at the forge | `kael_3` |
| 3 | Greater Faydark | lap: forest, north leg under Kelethin | orcs, elf guards, wolves, unicorns; wood and half elf newbies camping orc pawns, an orc train to Kelethin; druids at a fairy ring, woodcutters, a fletcher and archers, fairies darting | `gfaydark_4` |
| 4 | Oasis of Marr | lap round the oasis lake | crocodiles, dervishes, sand giants, spectres; a group on Lockjaw, a camp at the dervish tents; a caravan watering, fishermen, a desert trader's stall | `nro_0` |
| 5 | Everfrost Peaks | lap: ice canyons and the frozen plain | mammoths, wolves, polar bears, goblins; Halas' barbarians camping snow orcs, a gnoll train out of Blackburrow; barbarians round a fire in the snow, a goblin igloo camp, a shaman | `halas_5` |
| 6 | Nektulos Forest | lap: cobbled S-bends under the pines | bears, wolves, zombies, spiders; dark elves, trolls and ogres camping, a zombie train; necromancers raising the dead, Neriak's patrols, wisps, a watcher in the trees | `nektulos_0` |
| 7 | Lavastorm Mountains | lap between the lava flows | drakes, efreeti, fire goblins, snakes; a group waiting for Nagafen's lair, a goblin train; the fire goblins' camp, gnomes at the steam vents, drakes wheeling | `lavastorm_0` |
| 8 | Plane of Fear | lap round Cazic-Thule's temple | golems, tentacle terrors, scarelings; the raid at the zone-in rezzing after a wipe, a train; cultists round the green fire, adventurers running feared, a pyre | `eerie_8` |
| 9 | Plane of Hate | lap through Innoruuk's great hall and the church square | spectres, zombies, mimics, wisps; the raid at the zone-in rezzing after a wipe; a prisoner in the stocks, a bard at the pipe organ, raiders at the well | `neriakc_12` |
| 10 | Plane of Growth | lap round Tunare's tree | treants, unicorns, wolves, bears; a raid buffing up, camps on the wolves; druids round the old tree, herb gatherers, treants walking | `felwithea_0` |
| 11 | Plane of Mischief | lap through Bristlebane's garden | rats, bixies, unicorns, mimics; a raid buffing up, camps on the gorillas; a tea party of seat-swappers, a gnome running in circles, living chess, rats watching | `rivervale_0` |
| 12 | Estate of Unrest | lap round the mansion | undead; parties camping the yard, a train out of the mansion; a pyre for the dead, grave diggers, frightened newbies at the gate | `eerie_2` |
| 13 | **Veeshan's Peak** (reference) | point to point: zone-in → Hoshkar → pillow room → Phara Dar | Hoshkar, Silverwing (raid), Phara Dar, drakes, wurms, racnar; the raid buffing up, a group camping drakes; a bard for the raid, monks sparring, racnar prowling | `templeveeshan_3` |
| 14 | Butcherblock Mountains (new, 2026-11-22) | lap ~11,000: the shore below the docks → the dwarven path south → east to the giant dwarf statue at Kaladim's gate → the southern path west → up the central valley | Crushbone orcs, Kaladim's guards, aviaks, wildlife; dwarves and gnomes camping the orc camp, an orc train; a dwarven smithy throwing sparks, miners, haggling on the docks, Kaladim's guards mustered | `kaladima_6` |
| 15 | North Karana (new, 2026-11-23) | lap ~7,400: crossroads → south road → the plains past the druid circle → the diagonal west road | gnolls, hill giants, griffons, lions, wolves, centaurs; a druid kiting a hill giant, a gnoll train, camps on lions; farmers bringing in the hay, the druid circle, griffons overhead, centaurs | `northkarana_1` |
| 16 | East Commonlands (new, 2026-11-23) | lap ~8,200: below the Freeport gate → the winding road north → the east plain → past the Nektulos turning | Deathfist orcs, Freeport militia, pumas, wolves; a party camping griffons, an orc train to Freeport; the tunnel bazaar's stalls, a caravan for Freeport, the militia mustered, a campfire bard | `freporte_0` |
| 17 | Erud's Crossing (new 2026-11-24, rebuilt 2026-11-28) | lap ~4,960 on a beach at the water's edge round Kerra Isle: north shore past the sunken ship → west sweep → the village beach by the dock and the stilt hut → east shore | Kerrans; sharks, swordfish, fish, mermaids; the boat to Erudin, Erudites waiting on the dock; Kerran warriors sparring, Erudites fishing off the beach, a Qeynos trader | `erudsxing_0` |
| 18 | Plane of Sky | Point to point from Fairy Island to Butterfly Island | Thunder spirits, azaracks, harpies, griffins, pegasus herds, spirocs, bees, sphinxes, drakes and the Eye of Veeshan | felwithea_2 |
