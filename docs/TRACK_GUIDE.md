# Turning an EverQuest zone into a track

The complete recipe, worked out on Veeshan's Peak (`tracks/vpeak.json`, the reference track).
Two halves, both required:

- **A. The track works** — a route an EQ player knows through the real zone, built as a
  proper kart track: a smooth road in the zone's own textures, kerbs, continuous walls, nothing
  broken, no clutter in the way, architecture intact.
- **B. The zone is EverQuest** — the zone's look, its real inhabitants where they really live,
  its named NPCs, and things happening off the track that an EQ player recognises.

A track is done when every box in **Definition of done** (bottom) is ticked — the last one is
the user driving it in the desktop app. The quality bar is ROADMAP.md section 2.

---

## 0. Before you start

- The zone's files are in `Everquest/` (your EverQuest game files: `<zone>.s3d`, `<zone>_obj.s3d`,
  `<zone>_chr.s3d`, `<zone>.xmi`, `maps/<zone>_1.txt` ... — see `Everquest/README.md`).
- Dev server running: `cd game && npm run dev` (headless tests: `NO_HMR=1 npx vite --port 5199`).
- Know the zone as a player would: which entrance, which named mobs where, which rooms people
  remember. Ask the user for a reference map (EQ atlas / P99 wiki map) and the route they want.

## A. The track

### A1. Extract the zone
```bash
python3 tools/extract_zone.py <zone>        # work/zones/<zone>/ mesh, objects, materials
python3 tools/floorplan.py <zone>           # floorplan.png (floors by height) + floorplan.json
```

### A2. Plan the route on the zone
1. **Register the reference map onto the floorplan.** EQ maps are often rotated or mirrored and
   drawn flat (all levels on one sheet). Pick 5–6 landmarks you can see on both (rooms, octagons,
   junctions, a named spawn) and fit an affine transform (see VP: the atlas map was rotated 90°,
   residuals ~30–80 units — good enough to place waypoints, then check every room).
   Brewall map files (`Everquest/maps/<zone>_1.txt`) give exact points: a line
   `P x, y, z, r, g, b, size, label` is at **world (x, y, z) = (−y, −x, z)**.
2. **Look at the real geometry** where it matters:
   - `python3 tools/mapview.py route <track>` — the floorplan with the line and waypoints.
   - `python3 tools/mapview.py floors <track> x0 x1 y0 y1 --z lo hi` — floors with heights,
     lava in orange. Use it for multi-level places (a lair pit under a gallery, a corridor over
     another): **a flat map hides levels** — VP's map showed Hoshkar's pit joined to a corridor
     240 units above it.
   - `python3 tools/mapview.py objects <track> x0 x1 y0 y1 --z lo hi` — placed objects at kart
     height: architecture (orange: arches, columns, door frames, statues, dragon beds...) and
     clutter (yellow: rocks, crates, steam).
3. **Check connectivity before fighting the route**: if a waypoint "snaps" far away
   (`DEBUG_WP=1 python3 tools/export_track.py <track>` prints where each waypoint lands), its
   area is not connected to the rest — find out why (stairs taller than the step limit, a
   gap, a door frame) instead of moving waypoints around blindly.

### A3. Write `tracks/<track>.json`
Route keys (all optional except the first three):

| key | what |
|---|---|
| `zone`, `waypoints`, `half_width` | the zone, EQ (x, y) waypoints, road half width (22–25) |
| `line: "spline"` | the waypoints *are* the racing line: a smooth curve through every one of them, not routed (open ground with nothing to route round - a beach round an island). Design it as a curve, not as a route: see **An island course** below. `auto_start: false` keeps the start at the first waypoint (otherwise the exporter picks the widest straight) |
| `beach`, `sea` | `sea`: the sea's surface height (a kart in the sea is fished out and put back on the road; sea creatures swim at it). `beach: {z, inner, out, slope, depth, texture?}`: a sand beach the track lays along its line round an island, part of the zone (drawn, driven on, planned on): level at `z` from `inner` units toward the island to `out` units toward the sea, down to the waterline over `slope`, then `depth` under it; in the zone's own sand (default: the `course.road` texture), its scale and light. Needs `line: "spline"` |
| `open: true` | point to point (start → finish once), with `start_index` (grid length, ~22) and `runout` |
| `laps` | laps of a closed course |
| `wp_z` | per waypoint floor height (null = nearest) — multi-level zones |
| `step_up` | tallest step the planner takes (default 7). 12 where halls have stairs / raised floors: the road bed grades them into ramps |
| `avoid` | textures never routed over or under (lava, water): their floor is taken out of the planner's grid, solid or not - and the road's edges stop at them. Never list a surface the track builds over (a beach covers the sea bed at an island's lip: listed, it narrowed the road there to a few units) |
| `plan_over`, `plan_over_box` | non-solid surfaces planned as a **causeway** (a stone deck over lava), only inside the box |
| `bridges` | `[{from: [x, y], to: [x, y], z, ramp?, half_width?}]` — a **raised bridge** where the zone's way is too narrow for a kart track (VP: the pillow room's sunken aisle between the dragon beds' platforms): the road leaves the floor on its own deck — a ramp up (`ramp` units, default 140), level at `z` (the platforms' height), down again if the far end is lower — full width, walls on both edges, its sides down to the floor; nothing of the zone under it is reshaped. `gap: true`: it crosses a gap with no floor at all - the only way a route ever crosses one |
| `gentle` | 0 (default) or 4-8: how far out of its way the route goes to stay off steep ground. On open hilly ground the shortest way runs straight up every ridge; with `gentle` it winds along the valleys between them, the way a road is laid (Lavastorm 8; Everfrost, Growth 4). The waypoints must allow it: one on a hillside still has to be climbed to |
| `keep_objects` | extra objects that are architecture (door frames are already) |
| `min_floor_z`, `z_hint`, `level_room`, `steep_walls`, `smooth_open` | planner details (see export_track.py) |
| `course` | the track's look, from the zone's own textures: `road` (a floor texture: the road surface), `kerb` (a trim: the banded kerbs), `barrier` (a wall texture: the low walls along the edges); `road_bright` (light on the road); `barriers: false` (no walls) or `barriers: {left: false, right: false}` (open only the named side; sides are relative to the direction of travel and omitted sides keep their walls); the textures' scale is taken from the zone itself (`road_tile` etc. to override) |

Waypoint rules learned the hard way:
- **Through the middle of every door frame / arch** (objects `*FRAME*`, `*ARCH*`): one waypoint
  at the frame's centre. The road narrows to the opening; the frame stays.
- **Never on architecture**: a waypoint on a dragon bed or a column makes A* skirt it with a
  bulge. Put waypoints in the open, between things.
- **On open ground, fewer waypoints**: each is a place the road *must* go through. One beside a lava
  edge squeezes the road to nothing there, one up a side valley makes the route go in and come back
  out the same way (`doubles back`), one on a ridge is a cliff climbed. Six or seven, in the open,
  on the valley floors, and `gentle`; then look at the route from above and drop any it bends to.
- **Look at the floor under every waypoint before blaming the planner** (`python3 tools/mapview.py floors
  <track> x0 x1 y0 y1 --z lo hi --out f.png` prints the heights over the route). The Oasis climbed a
  plateau 24 high and went through a hollow 50 deep only because one waypoint stood on the one and the
  straight way between two others led through the other; moving three waypoints a little took its kinks from
  110 to 6.
- **Raised floors** (~10–15 up) and stairs: `step_up: 12` lets the planner take them (the road
  bed grades them into ramps) — but check what is *on* the raised floor (VP's pillow-room
  platform has a lava moat): often the clean line is round it.
- **The start**: on an open course the grid is the first `start_index` path points; keep it on
  open, level road well clear of the zone-in's furniture (VP: 45 points), or the chase camera
  behind the back row ends up in it.
- **A road taken both ways** (out to a lair and back): give the way out the *same* waypoints as
  the way in; the exporter splits them into two lanes (keep right) and shares the road.
- **A roundabout** at a dead end: waypoints round the centre, anticlockwise for keep-right.
- **Over lava**: `plan_over` + a tight `plan_over_box`; the causeway is flagged only where there
  is no solid floor.

**An island course** (Erud's Crossing, round Kerra Isle): a sandy track at the water's edge,
the island on one side and the open sea on the other, the way kart racers build a beach course.
- The island's shore drops straight into the sea, so the track lays its own beach (`beach`) at
  water level (2–3 above the sea) - never a route up on the island's slopes: that is the
  interior, and hilly.
- Draw the line as a curve, not a route (`line: "spline"`): take the island's outline at the
  beach's height (where its ground rises out of the sand), keep everything the road must clear
  (the island's foot, a dock, a hut on stilts) at least the road's inner half + kerb + wall away,
  then smooth it hard - a low-pass of the outline round the island's centre (6 harmonics), pushed
  out until it clears everything - and add a few broad outward sweeps for rhythm. Big flowing
  bends (no radius under ~180 at 80 units/s: a kart turns at ~50), no kinks; the line through
  the waypoints every ~120 units. Check the beach's sea edge stays clear of the zone's own
  geometry in the water (Erud's sunken ship).
- Bound the sand on both sides of the line. Extending it to high ground fills the bays.
  Erud's Crossing uses `inner` 31 and `out` 40. The road stays dry and each bank slopes
  under the zone's water. Both sides are open. Set `sea` for recovery in deep water.
  Check the racing surface across its full width before placing swimmers in either channel.
- The sea's own creatures in the water (`swim`, `wade` vignettes - sharks, swordfish, fish,
  mermaids), the island's people on the land side only (`npcs3d` `side`). The sea is opaque:
  only what breaks its surface shows.

### A4. Export
```bash
python3 tools/export_track.py <track>      # route, lanes, causeway spans, grid, NPC/scene config
python3 tools/export_gltf.py <zone>        # zone: clutter cleared off the road, architecture kept
python3 tools/export_npcs.py               # every track's inhabitants, named NPCs' looks, people's gear
```
(`python3 tools/build.py <track>` does all of it, plus music.) Read the export output:
- **A route that cannot be driven stops the export.** It names each stretch that failed (from which
  waypoint to which, both floor heights, why) and writes nothing: the last good track stays. Look at
  the real geometry there (`tools/mapview.py floors`) and choose another way through, or build a
  bridge (`bridges`) - never a waypoint moved until the message goes away. A `wp_z` more than 12 from
  any floor, a bridge whose ends are not on a floor, or too steep for karts, stops it the same way.
- `doubles back near path point N` → fix the route; no warnings allowed.
- `steeper than a kart track` (more than 0.7 up or down per unit along) → `gentle`, or a waypoint
  moved off the hill. In a hall it is usually stairs: the road bed grades them.
- A corner is never rounded through a wall or over a ledge: where the zone leaves no room for the
  curve, the bend stays as tight as the opening (and the road shows you where the route is poor).
- `N floor cells under M pieces of architecture taken out` — architecture blocked for planning.
- `objects cleared off the road` — only clutter (rocks, crates, steam, braziers) may be cleared.
  Check the names (`tools/mapview.py objects`); architecture in that list is a bug.

### Rules for the track (from the user — never break these)
- **Walls never break.** Continuous along both edges the whole way; the only openings are where
  the track itself joins or crosses another stretch of the track. A gap where "the zone's wall
  is the edge" is still a gap: the player drives off the track through it.
- **The road uses the full width available** — wall to wall in halls, corridors and caverns
  (the walls are measured out to 60; a side reaches its wall up to 46 out, `course.max_width`),
  the whole causeway over lava; capped only in open ground with no wall in reach
  (`course.open_width`, default 36 half-width). Nothing living narrows the road: NPCs stand
  beside it, never shape it.
  **Each edge goes out to its own wall**: the racing line is rarely in the middle of a hall, so
  the road has a half width on each side (`roadWL` / `roadWR`), each from the free floor on that
  side. An edge follows the wall beside it (it does not pull in for a corner further on), and
  narrows only where something stands on its side.
- **A narrow way is bridged, not squeezed.** Where the zone's way is too narrow for a kart track
  (an aisle between raised platforms, a gap between ledges) but there is room at another level,
  the road rises onto a bridge (`bridges`) rather than shrinking to single file.
- **A roundabout's mouth is one paved merge.** The road to the ring stops at the ring's outer
  edge and its last cross-section runs on straight into the ring's band under the ring's road:
  no lava (or floor) shows between them, whatever the angle the road meets the ring at.
- **A fork is one paved junction.** Where a road taken both ways splits (the way back leaves
  through a different door), the trunk and both branches are paved together across the whole
  junction; the branches part at a single nose with a wall between them. No kerb ever runs
  across another stretch of road (kerbs are left out wherever they would lie on one).
- **A road taken both ways is one road**, full width, kerbs only at its outer edges, drawn once
  (`shared` / `shared_later` in the exported track); the karts keep right on it. Never two
  separate lanes side by side.
- **A narrow gate is taken straight.** Where a zone's streets are narrow (the Plane of Hate: no
  loop 24 wide anywhere), find the gates the loop must pass (a door, an arch, piers) and put each on a
  straight, entered square; the turns go where the floor is open. A hairpin round a statue or a turn
  through a doorway is what makes a track feel cramped. To find them: each spot's distance to the
  nearest wall at kart height, and which open areas still join up at a given width.
- **No folds, no jogs:** the line's corners are rounded (`min_radius`, default 50 — about the
  widest road's half width) until the road and its walls never fold over on the inside of a
  bend, measured at every scale (1, 2 and 3 points either side): a short sharp kink folds a
  wide road as surely as a long tight bend. The road's cross-sections are square to the line's
  heading smoothed over a few points (an S-bend in the racing line does not swing a wide edge
  back on itself), and each edge is smoothed as a line in the world, never wider than its
  limits; where an edge would still fold it is pulled in a little and smoothed again round the
  spot - a curve, never a notch. The road's own bend is never "another road alongside".
- **Two stretches side by side** (a switchback, the legs of a hairpin seen across open floor)
  share the space between them with one wall between them back to back — never a sliver of
  floor between two kerbs.
- **Smooth and seamless:** the racing surface has no steps, seams, jagged textures or artifacts.
- **Low clutter does not shape the road:** rocks, crates, braziers, bones etc. are ignored by
  the planner and cleared off the road; architecture and trees are routed round.

### How the track is built (what you get from the course settings)
A kart track is a modelled road, not the zone's bare ground:
- **Road bed** (`game/src/course.js`): along the line, a straight cross-section (a little
  banking where the ground leans) fitted to the zone's ground and smoothed along the track.
- **Road surface:** a ribbon 0.3 above the bed in the `road` texture, at the zone's own
  texture scale, lit by the zone's baked light where it runs — it reads as the zone's floor,
  but clean, smooth and continuous. Karts drive on it. The texture is laid in the zone's own
  coordinates (as EverQuest lays its floors), so where two stretches meet or overlap — a fork,
  the mouth of a roundabout — the stones line up with no seam.
- **Road width** (per side): the nearer of the free floor on that side (`room_r` / `room_l`
  from the exporter) and the nearest wall at kart height (`race.js` `measure`: a wall face
  steeper than 60° or an overhang — never a hillside rising beside the road, which the road's
  bed is cut into). The free floor: out across the line a unit at a time while there is floor
  the road can be laid on — every floor the zone has counts, including floor the planner will
  not route on (round lava, under a wall's foot, under a low branch), within what the road's
  bed cuts (up to 20 above the road: along a hillside the road is a shelf cut into it) and fills
  (up to 20 below: along a ridge or across a slope the road is an embankment). Where the
  planner holds no floor (with `steep_walls` it leaves out slopes over 44°, like Oasis's dunes)
  the measure reads the zone's own ground (`GroundQuery`: any surface up to 60°). It stops at a step of more than 7 between neighbouring 4-unit cells (steeper
  than 60°: a ledge, a riser) — unless the floor beyond is within 5.5 of the road itself (a low
  dais or kerb beside the line, or the line climbing onto one) — at the footprint of a column,
  statue or lava pool, at a wall face at kart height (exact to a unit, from every steep triangle
  of the zone: `WallMap` — posts, tree trunks, the cavern wall; never the planner's coarse
  4-unit cells, where one trunk would close the cell under the line), at any part of a placed
  object at kart height whatever its slope (a tent's canvas: the road's bed never reshapes an
  object — `planner.npz` marks object triangles, `tri_obj`; those of a tree that comes off the
  finished road do not count: `export_gltf.comes_off`, the one rule both steps use), at floor under something lower
  than 7 (a rock slab, a low roof; a high branch is fine), or at two cells in a row with no
  floor at all. One stray sample of the floor beside the line does not count (the middle
  of three neighbours is taken). Then: eased along (an edge moves in and out by at most ~2 units
  per path point: round a tree or a post and straight back out), never wider than the floor
  allows — and **never under ~20 across where the floor allows it** (`min_width`): a side the
  easing cut back for a narrow spot nearby gets its room back, and a side with room makes up for
  one without, eased in and out; the edge smoothing after it keeps that width. To see why a stretch is the width it is: `node game/tools/width_stages.mjs <track>
  <path points>` (each side after each stage) and `DEBUG_ROOM=<x:y,...> python3
  tools/export_track.py <track>` (where and why the floor walk stops).
  **Through a gateway** (an arch, two posts: tight, with room before and after) the posts are the wall:
  the road goes right up to them, kerb and low wall run into them. Put a waypoint in the *middle* of the
  arch: a line that cuts the corner leaves a kart 5 units on one side and 15 on the other.
  Where the zone itself is narrow (a ridge, a gap between rocks), the route is what changes:
  another way through, or a bridge (`bridges`).
- **Kerbs:** banded strips in the `kerb` texture on both edges, except where they would lie on
  another stretch's road (a fork, a junction, a crossing).
- **Barriers:** by default, a low wall (2.6 high) in the `barrier` texture along both edges, the whole way; a course can open only its seaward or exposed side with `course.barriers: {"right": false}` or `{"left": false}` (relative to travel direction). The road width must still stop at the real edge, and an open side must not get an invisible collision rail. Walls are otherwise broken only where the zone's own wall is the edge, where another stretch of the track runs alongside or crosses (shared lanes, junctions), and on the inside of turns too tight for it.
  Short gaps are closed, short stubs dropped: walls run in long clean lengths, with end caps.
  Karts bounce off them (`keepInside`).
- **The zone under it** (`game/src/roadbed.js`): the zone's ground under the road and kerbs is
  cut / filled to 0.7 below the road bed, so nothing pokes through; beside the road it blends
  to the natural ground. Anything with something beneath it (a roof, a platform, an arch) is
  left alone beside the road. Over lava (a causeway) the road's edges run down into the lava.
  A step's or a kerb's side under the road comes down with it, up to 8 high: EverQuest's steps are
  not joined to their sides, and a side left standing showed through the road as a thin strip (the
  Temple of Veeshan's green steps). `road_check.mjs` reads the collider at three columns a path point
  and can miss a strip that thin: look down the road (`road_shots.mjs`) wherever the road crosses steps.
- **Off the road** you slow to 60% (boosts carry you over).
- No generic fences, no painted lines.

A track's data must come out the same, to the bit, on every computer (online races compare
fingerprints, `tools/prints.py`): a number from `sin`, `cos` or `atan2` written into it is rounded first.
Windows' maths library and Linux's differ in the last digit (the start heading did, on four tracks).
`tools/windows/build.sh --test` builds every track under Windows and compares.

### A5. Check in the game
```bash
node game/tools/audit.mjs <outdir> 16 <track>         # 16 views down the road -> sheet_<track>.png
node game/tools/road_shots.mjs <track> <outdir> i...  # views at chosen path points
node game/tools/road_check.mjs <track>                # road smoothness, zone poking through
node game/tools/top_shot.mjs <track> <i> <span> <png>  # straight down on the built track (junctions, widths)
node game/tools/sweep.mjs 200 <track>                 # autopilot race: rescues (stuck spots), errors
node game/tools/steer.mjs "http://localhost:5199/?track=<track>&mute"   # real keypresses
```
Look at every sheet: anything standing in the road, sliced geometry, black or missing textures,
walls with gaps or stubs, a road through a wall → fix at the source (route, architecture list, planner),
not with a one-off hack.

## B. The zone is EverQuest

### B1. Look and sound
- `game/src/world.js`: `ZONE_HEADER` (the zone's own fog / sky / clip) and `ZONE_LOOK`
  (light, open sky, hour). Compare with real EQ screenshots of the zone.
- Night zones stay readable: `ambient` / `gain` in `ZONE_LOOK` (Nektulos was nearly black at the
  zone's own light). Fires, glows and spells add their light without washing a bright sky out; so does a creature that *is*
  light (a wisp: its texture fades to black, and drawn as a solid it had a black fringe).
- Music: the zone's own tune (its `.xmi`: `music3d` / `music_zone` in the track file), played as
  EverQuest scored it by `tools/export_music.py`, looped on the bar. Pick a tune long enough to race to
  (over 30 s). If DJ NeoBitz remixed the zone's tune, add the track to that song's `tracks` in
  `SONGS` (`tools/soundtrack.py`) and run it on his mixes: the DJ NeoBitz soundtrack plays it there.

### B2. Who lives there, and where
1. **Named NPCs — exact spots**: Brewall's map file (`Everquest/maps/<zone>_1.txt`, P lines,
   world = (−y, −x, z)). VP: Hoshkar (−558.6, −1444.2, 269.9) → world (1444.2, 558.6, 269.9),
   exactly on his platform's top.
2. **Their look**: the zone's `<zone>_chr.s3d` models (`python3 -c "from eq_chr import
   Characters; print(Characters('<zone>').names())"`) and skins (`<model>ch<NN>01.bmp`: skin NN).
   **Look at every model before you write its name in a scene** (`tools/npcview.html`): a code is
   not a word. `MEP` is the man-eating plant, not a mephit; `WLM` a walrus-man, not a wolf; `DER` a
   whirl of weapons, not a dervish cutthroat (they are people). And **look at its skins**: nearly
   every creature has several, and the first is rarely this zone's. Goblins: 0 green, 1 red (fire),
   2 blue (ice). Giants: 0 hill, 1 fire, 3 ice, 4 sand. Orcs: 2 snow. Bears: 0 brown, 1 black,
   2 polar. Wolves: 0 grey, 1 black, 2 white. Mammoths: 1. Drakes: 0 black, 1 green, 2 red, 3 blue.
   Freeport's and Qeynos' men (`FPM`, `QCM`): 0 a tradesman in an apron, 1 the guard in his tabard.
   Hoshkar is `DRA` skin 4.
   - `skins`: `{"GOB": 2, "GIA": 3}` - what the zone's creatures wear, everywhere on the track.
   - `variants` (in `npcs3d`), or `"STG.1"` for a model's name in a scene: one of its other skins.
3. **Common mobs**: what kind lives where — a P99 wiki zone map with spawn dots (colour key),
   registered like A2.1; or a spawn database. They are spread along the road (`npcs3d`) in the
   areas they really live; nudged off the road where the track runs through their spot.
4. In the track file:
   - `scenes`: `{name, model, variant, height, at: [x, y, z], breath}` plus which way it faces:
     `face: "racers"` (looks back down the course at the karts coming — a boss at the finish),
     `face_at: [x, y]` (a point, e.g. the road onto its island), or `yaw` (degrees) — named NPCs.
     Check each from the road (`road_shots.mjs` at the stretch before it): it must look at you.
   - `npcs3d`: `{model, count, height, variants?, wander?, side?}` — common creatures by the road
     (`side: "left"` / `"right"`: on that side of the road only, relative to travel - an island's
     people on its land side, never on the sea side).
     `height` is the model's height in its rest pose: a creature that rests flat (a bat with its
     wings spread: 3 tall, 23 across) needs a small value (bats: 1.2, about a 9-unit wingspan).
     Look at each new creature whole (`tools/npcview.html`) before placing it: the exporter once
     cut every face longer than half a model's height, which took the bats' wings, the snakes'
     bodies and parts of spiders, beetles and dragons (`keep_faces` in `tools/eq_chr.py` now
     measures the model's largest extent).
   - **Where a model is found**: the track's own zone first, then the creatures every zone shares
     (`global_chr.s3d`: `SKE` is the skeleton; `SKU` is a skunk). A name found in neither stops the
     export. A model without an animation borrows it from one with the same bones, its own sex and
     the nearest build (townsmen from human men, Coldain from dwarves).

### B3. Life off the track: a lived-in EverQuest world
The scenery beside the road is EverQuest being played: what a player saw in that zone in 1999-2001.
Ask of every track: *who adventures here, what do they hunt, where do they rest, what is the zone
famous for?* Then give it, most important first (the intro shows the first five that are apart):
- **Its people** (`people`): the player characters who adventure there, in the armor of their
  level - `pc_<race>_a<armor>` (armor 0 cloth, 1 leather, 2 chain, 3 plate: `pc_DAM_a1` a dark elf
  in leather, 4 a monk's robes, 10-16 a caster's robes - humans, erudites, high elves, dark elves and
  gnomes: `pc_ERM_a13`); the exporter makes any that are named. Newbie zones their home city's races in cloth and leather (Nektulos: dark elves, trolls,
  ogres; Everfrost: barbarians; Faydark: wood and half elves, gnomes; Butcherblock: dwarves,
  gnomes, halflings; Karana: humans, halflings); the planes and raid zones raiders in plate and
  chain. They fill its camps, its travellers and the crowd at the start; every race its own
  height (an ogre towers over a gnome). What they carry is handed out by class (B4).
- **Camps** (`camp`, `fight`): the heart of it - a party pulling, killing, looting, resting.
  Pulls run along the road, not away from it, so a racer sees the chase and the fight.
- **The crowd** (automatic): the zone's people (a third of them visitors of every race - a crowd
  of only gnomes and dwarves hides behind the wall) packed two deep behind the walls of the start
  straight and in six knots of onlookers round the lap, turning to the karts and cheering /
  waving them by.
- **Travellers and trains** (`travel`): players running through, some running from a pack.
- **What the zone is known for**: its named NPCs and famous fights (`named`, `raid`, `kite`,
  `train`), its creatures where they live (`herd`, `npcs3d`), its signature places (Erud's
  Crossing's dock, the Oasis' dervish camp, Butcherblock's orc camp, a raid at a plane's zone-in).

`vignettes` — each is in the world all race, and a sight the intro's flyover passes (`intro:
false`: not in the flyover). Place them by `along` (a fraction of the lap: beside the road there,
on the side with room) or `at` (EQ x, y[, z]: a place in the zone, e.g. a campfire or a dock):

| kind | what |
|---|---|
| `named` | a named NPC from `scenes`, by `name` (Hoshkar on his platform) |
| `raid` | `count` raiders (`heroes`, default the zone's `people`) in an arc round a monster (`foe`, `foeVariant`, `foeName`): melee close, casters back, spells cast; the monster turns on them and breathes (`breath`) |
| `train` | a monk (`hero: pc_HUM_a4`) pulling a pack (`foe`, `count`) down a hall: give `at` and `to` (EQ x, y, z); the exporter plans the run on the real floor; he runs it end to end and back, the pack on his trail |
| `kite` | a player running rings round a giant |
| `camp` | a party of `count` (`heroes`, default `people`) camping a spawn as EverQuest is played: they sit and rest (casters get up to buff); the puller runs out to the monster (`foes`, `foeHeight`) where it spawns, away from the road, hits it and runs back with it on his heels; the party stands and kills it (melee round it, nukes, the tank healed); it dies and lies there, one kneels to loot, they sit again; the corpse rots and it pops again. No `foes`: a party resting - a raid at the zone-in (`count` 14-18, `stand` the share on their feet, `dead` corpses of a wipe that the clerics rez one by one) |
| `fight` | `pairs` small camps (one or two adventurers each) round the spot, each pulling the `foes` (guards: `heroes: ["KAM"]`, `heroHeight`) |
| `travel` | players running beside the road over a stretch (`along`, `span` of the lap), `count` groups of `group` in single file, `sow` the share under Spirit of the Wolf (faster, its sparkle); `chase`: a train - `chasers` of those monsters (`chaseHeight`) on their heels. They run the stretch, leave it, and come round again out of sight |
| `crowd` | `count` onlookers (`heroes`, default `people`) at a spot, cheering and waving the karts by |
| `herd` | creatures wandering in an area |
| `wade` | the sea's people (mermaids: `models`) at its surface off the road, `depth` of them under the water, turning to watch the karts; `swim` of them swimming slowly along the shore |
| `swim` | the sea's creatures in open water on the sea side, `out: [near, far]` beyond the road's edge: `how: "fin"` - sharks circling, the dorsal fin cutting the surface; `how: "leap"` - swordfish and fish (a school: `group`) leaping clear in an arc and diving back, EverQuest's splash ring where they break the surface. `models`: several kinds, a school of each. All round the lap, or over a stretch of it (`along`, `span`); in a lake, `water` is its surface (the Oasis' crocodiles) |

Place them where an EQ player expects them (VP: the raid on Silverwing in the pillow room,
where raids camp), visible from the road, never on it (rings shrink until clear; skipped scenes
say why in the console: `node game/tools/npc_check.mjs <track>`). The same check measures every creature's whole
body against the road (`ON THE ROAD`): a low, long one reaches much further than its height says (a
crocodile is thirteen times as long as it is high: Lockjaw's tail lay across the Oasis road). **Close to the road**: on a wide
road a kart in the middle is ~40 from each edge, and anything much more than ~15 past the wall is
a speck at the side of the screen at racing speed - keep a camp's `radius` small (9; 14 for big
foes) and look at it as a racer does (`scene_shots.mjs`: from the road, through a long lens). Look
again after a route moves: scenes go with the road, and can end up behind their own props, in front of
a wall of fire (Fear's golems) or in among a herd (Halas' crowd and the mammoths).
**A scene beside the road places itself where it is seen** (`scenePlace` in `game/src/npcs.js`): the
nearest spot to `along` that is in view for 2 seconds at racing speed, shows most of someone sitting
over the wall with no rise of ground in front, and stands on level, dry ground; where a zone has no
such spot, the best it has. `npc_check.mjs` prints how long each is in view: `!` marks one seen for
under a second - move its `along`, give it a `side`, or let it be a sight of the intro only. A small
creature (a goblin, a crocodile) belongs in front of its tent, on the road's side of it. `"by":
"water"` puts a `life` scene at the water's edge, facing it. An `at` place on top of an object (a monument, a block) puts the party on
it: give `at` its height (`[x, y, z]`) or use `along`.

### B3b. Each zone's own life (`life`)
The vignettes are EverQuest being *played*; `life` is the zone being *lived in* - and it is what
makes one zone unlike another: **with the HUD off and only the life beside the road in view, a
player should know which zone they are in.** Give every track its own mix (`game/src/life.js`), from
what the zone is known for: Faydark's druids chanting at a fairy ring and woodcutters under
Kelethin, Nektulos' necromancers raising the dead and wisps in the dark, Karana's farmers and
griffons circling overhead, Fear's cultists round a green fire and adventurers running feared,
Butcherblock's dwarven smithy and miners, Mischief's tea party where everyone keeps changing seats.
Every track has at least one of each of the five kinds, and one conflict.

An entry is a place - `along` (beside the road part way round the lap; `side`, `out` how far past
the wall) or `at` (EQ x, y[, z]) - the zone's own objects set there as `props`, and its `roles`:

| key | what |
|---|---|
| `kind` | `loop` (ambient loopers), `work` (workers and crafters), `watch` (spectators who react to the karts), `duel` / `chase` / `trade` / `ritual` (conflict: different every round), `story` (a scene that implies a larger event: `scene` `campfire`, `pyre`, `caravan`, `muster`) - each fills in default roles; `roles` replaces them |
| `props` | `[{model, at: [along, out], yaw, scale, lift}]` - any of a zone's placed objects (`<zone>_obj.s3d`): `"CAMPFIRE"` from the track's own zone, `"butcher:ANVIL1"` from another's (exported by `tools/export_npcs.py`; animated textures - a campfire's flames - cycle as in the zone) |
| `roles` | `[{who, count, does, place, react, ...}]` - `who`: `pc_*` people or the zone's models (`height` for those); `place`: `ring` (round the place, `ring` its radius), `line` (along the road, `gap`), `rank` (rows facing the road, `per` a row), `prop` (beside prop `prop`, `reach` off it), `center`, or `at: [along, out]` |
| `does` | loopers: `pace` (a beat along the road, `reach`), `ring`, `stops` (from spot to spot, `at`: the clips done at each), `graze` / `wander` (beasts: a few steps, head down), `fly` (circling overhead: `alt`, `reach`, `speed`); workers: `hammer` (sparks off the anvil: `anvil` its height), `chop`, `mine`, `dig`, `haul` (between its spot and `to` / `target`), `craft` / `fletch` / `cook` / `pray` (kneeling at it), `fish`, `shoot` (archery at `to`), `play` (a bard: `instrument` T02 lute / T03 flute), `chant` / `cast` (`fx` spells); people: `idle`, `guard`, `watch`, `cheer`, `sit`, `mourn`, `fear` (feared: dashes, crouches, looks round), `swap` (to someone else's spot - Mischief; `sits`), `spar` (in pairs, `duel`), `chase` (`chase`), `trade` / `shop` (`trade`) |
| `react` | how it takes a kart coming by (a cheap check of the karts nearby: distance, and whether one is coming its way): `watch` (its head turns to follow the kart, its body when it passes behind), `cheer`, `wave`, `fist` (a fist shaken at one that cuts close - EverQuest's rude, S04), `flinch`, `cower`, `snarl`, `flee`, `none`; then it goes back to what it was doing |
| `intro`, `rank` | a sight for the race intro's flyover (lower ranks get priority, vignettes included) |
| `fx` | a ritual's surge (every few seconds, all at once): an EverQuest spell effect (`fear`, `snare`, `root`, `buff`, `lightning` ...) |

Spacings (`ring`, `gap`, a `rank`'s rows, sparring pairs, "nobody standing here") are a person's (6 tall)
and grow with the role's `height`: Kael's 22-tall storm giants stood inside each other at a person's
spacing. A fight's monster keeps its whole body clear of the other scenes (a wurm is 28 tall and half as
wide).

Everything is EverQuest's own animation (S04 rude, C09 archery, T02 / T03 lute and flute, D01 / D02
flinching, L08 crouching are exported with the rest), queued as small loops with random lengths and
counts, so lap two never repeats lap one frame for frame. Check: `node game/tools/scene_shots.mjs
<track> <outdir>` (every entry is a scene), `node game/tools/perf_check.mjs <track>` (the frame rate).

### B4. Characters look and move right
- Player characters carry EQ items (`gequip.s3d`) on their hand / shield bones and fight in
  their class's style: sword and board, two-handers, dual wield, casters casting (T04–T06), monks
  punching and kicking, rangers with a bow. `game/src/loadout.js` gives each a class its race can be
  and its armor suits, then a weapon that class uses, as fine as the zone's players carry: no two of
  the same race and sex in the same armor hold the same near each other until every combination is
  taken. What exists, and how fine it is, is listed in `game/src/wardrobe.json`; `npcview.html`
  (`hold=R:IT1,S:IT200`) shows an item in a hand.
- Monsters use the attacks they have (dragons C02/C05, raptors C05/C10, drakes C05); a model
  missing clips borrows them per clip from one with the same bones (wurms from dragons).
- Walk / run cycles are played at the speed the NPC moves (no sliding feet).
- A head that follows a kart is turned from the pose the animation gives it, every frame. three.js
  writes a bone only when its animated value changes, so a head the clip holds still keeps whatever was
  done to it last: turning that again each frame spun Kael's giants' heads round and round.
- EverQuest's own clips for the life of a camp (`CLIPS` in `tools/export_npcs.py`): P02 sit down
  (ends seated; played backwards it is getting up), P05 kneel (looting), D05 dying (ends lying;
  backwards: rezzed), S01 cheer, S03 wave. A monster without D05 keels over.
- A creature's texture set (`"skins": {"GIA": 3}`, `variants`) brings its own head when the model
  has one (`GIAHE03`): EverQuest's giant model is the cyclops (set and head 0), the hill giant (1), the
  forest giant (2), the ice giant (3) and the sand giant (4). Head 0 for every set gave Everfrost's ice
  giants one eye. A track that names a giant names its set.
- A creature stands where its bind pose's lowest point is: that is right for most (a bat's, a drake's,
  a spectre's idle is in the air on purpose; a clip that dips below is raised out of the ground). One
  whose idle hangs above its bind pose but walks (the Plane of Fear's dracolich, 18 units up) gets
  `"grounded": true` in `npcs3d`: its feet on the ground as it stands.
- Someone in the water is placed by the pose they show, measured on the skinned body: a mermaid
  swimming curls her tail up, and placed by her bind pose she sat on the water, tail and all.
- Nobody stands where they could not walk from their scene's middle: no step the height of a wall on
  the way (`onFoot` in `game/src/npcs.js`). An `at` scene with no height takes the first surface from
  above, which can be a wall's top: give it the ground's height (`"at": [x, y, z]`, as for Everfrost's
  fort, whose fight was on the battlements).
- A masked material (render 0x13) whose texture is a DDS with no holes of its own is keyed by colour:
  its background, the colour of its first pixel where it reaches the edge, is the hole (as palette
  index 0 is in a paletted texture). Erud's Crossing's boat had solid brown sheets for rigging.
- Check: `node game/tools/npc_shot.mjs <track> <name> out.png`, `game/tools/npcview.html`.

### B5. The race intro

The intro plans its moves when the grid loads. Use `rank` to put the two most distinctive
scenes first. `intro: false` excludes a scene. Keep the subjects at least 70 units apart.
A full sequence takes 14.4 seconds.

1. The opening shot looks down a clear stretch of road or uses a landmark view from
   `VISTAS` in `game/src/intro.js`. Supply the endpoints and target in game coordinates.
2. Two moving shots frame the action. The camera aims at the scene as a whole so a turn
   or attack by one actor cannot whip it around. The lens path and sightlines must be clear.
   Check low barriers in screenshots too. The collision mesh can miss foreground trim.
3. The last 4.8 seconds take the camera from above the front row back through the field
   into the first player's chase view. The flight shortens under low ceilings. The chase
   camera then holds for half a second before the countdown.

Enter / Space / Esc or A / Start skips the intro in a local race.

### B6. Check

`loadHeroes` loads the armor variants for each job from `wardrobe.json`. The same table
guides the exporter. At placement `Loadouts.dress` compares complete outfits within 130
units, including bare hands and tools. Keep a scene seed when comparing two changes.
`npcview.html` and the game share the same attachment code.

```bash
node game/tools/gear_check.mjs <outdir>
node game/tools/audit.mjs <outdir> --intro <track>
node game/tools/ride_check.mjs <track> 60 '&fixed&racer=ELM_1'
node game/tools/intro_shots.mjs <track> <outdir>   # 3 shots down each flyover run, 5 down the crane move
node game/tools/npc_check.mjs <track>              # what was placed, what was skipped and why
node game/tools/scene_shots.mjs <track> <outdir>   # every scene from the road, close up
node game/tools/scene_shots.mjs <track> <outdir> <scene #> 40 4   # one scene over 40 s (a camp's cycle)
```

---

## Definition of done
- [ ] Route matches the agreed route; export prints no warnings.
- [ ] No architecture in the "cleared" list; door frames, arches, columns, statues intact.
- [ ] Down the whole track (road_shots / audit): a continuous road with kerbs; walls or the
      zone's walls along both edges with no stubs or random gaps; nothing in the road; nothing
      sliced, floating or poking through; no black / missing textures.
- [ ] The start: the grid on open, level road; the camera behind the back row clear of walls.
- [ ] Intro (`intro_shots.mjs`): every run shows its sight (not a wall, not inside it), the crane
      move clear of walls and lands in the chase camera; no captions over scenes; skippable.
- [ ] Junctions and forks from above (`top_shot.mjs`): one paved surface, no kerb across a
      road, edges at the walls.
- [ ] Named NPCs at their Brewall spots, in their own looks; commons where they live;
      off-track scenes visible from the road and behaving like EQ gameplay.
- [ ] The desktop app rebuilt (`cd game && npm run dist`).
- [ ] **The user has driven it and is happy.** Their feedback goes into ROADMAP.md.

### Suspended courses and camera checks

Use an open spline with `course.skyway` and one height in `wp_z` for each XY waypoint. The exporter resamples all three coordinates together. Preserve the ground, buildings and chains under and over the route. Use the visible deck itself for collision. Check the full width and camera clearance, including the grid and the run beyond the finish. On an open course the road check must stop at the last segment.

Use explicit three-dimensional centres for flights over empty air. For a scene made entirely of flying roles the height is the reference for the flight's altitude. Grounded roles still need terrain. A gate on a named scene marks the approach. Check the actor from the road with `npc_check.mjs`, then inspect the whole route with `audit.mjs`. A vista aimed inside a building will fail the intro clearance check.

Keep horizontal steering on the chase arm. Measure the player's horizontal screen position through bends, drift, boost and rear view. Check narrow ceilings before increasing height. When whole materials disappear between frames, freeze the simulation and run `node game/tools/render_check.mjs` against the dev server. Test the actual drawing buffer before changing mesh sorting or the video encoder.

### Checking the view from the road

Run `node game/tools/sight_check.mjs` with the dev server up. Supply track names for a smaller pass.
It samples a moving camera and the actors at race speed. Check the reported groups from the road
with `scene_shots.mjs` and review the intro before removing a group. Some landmarks have a shot
of their own and some swimmers spend most of a lap underwater.

Use a three-coordinate `at` for an exact airborne centre. The role’s `alt` is added to that
elevation. A patrol spaces actors around a circle. A flock uses a staggered V scaled by body size.
Both share a turning speed. A blocked orbit is raised in steps and skipped if none clears.
If a group disappears, move its centre into a clear sightline and check again.
