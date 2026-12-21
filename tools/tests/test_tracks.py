"""Every track file (tracks/*.json) says only what the tools and the game understand: no EverQuest
files needed. With them (the Everquest/ folder), every creature, skin and prop it names is looked up too.

    python3 -m unittest discover -s tools/tests -t tools
"""
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from eqfiles import eq  # noqa: E402

TRACKS = {p.stem: json.loads(p.read_text()) for p in sorted((ROOT / "tracks").glob("*.json")) if p.stem != "zone_headers"}
KEYS = set("""name title sub zone waypoints half_width gentle laps line auto_start sea beach open start_index runout wp_z step_up avoid
    plan_over plan_over_box bridges roundabout keep_objects object_reach min_floor_z z_hint level_room steep_walls
    smooth_open min_radius drop_dead_ends course music3d music_zone npcs3d skins scenes people vignettes life""".split())
COURSE = set("""skyway road kerb barrier road_bright road_tile kerb_tile barriers max_width min_width
    open_width ramp smooth bank height width barrier_tile""".split())
PLACED = set("kind title along at side intro rank radius".split())
VIGNETTE = {
    "feature": "", "named": "name", "fight": "foes pairs foeHeight heroes heroHeight", "herd": "model count height",
    "camp": "count stand foes foeHeight heroes heroHeight dead", "kite": "hero foe foeHeight",
    "travel": "span group count sow chase chasers chaseHeight heroes", "crowd": "count heroes",
    "wade": "models count group height depth swim out", "swim": "model models how count height out speed group length phase depth water span",
    "ship": "model height water keel loop speed lead deck crewCount crew", "raid": "foe foeName foeHeight foeVariant count arc heroes heroHeight breath",
    "train": "to hero foe foeHeight count"}
LIFE = {
    "loop": "route", "work": "task", "watch": "", "duel": "", "chase": "with chasers speed", "trade": "with customers",
    "ritual": "with fx", "story": "scene"}
LIFE_ALL = set("who count height roles props react out reach by".split())
ROLE = set("who count does place ring react height gap look spread at target prop anvil to per fx instrument alt reach speed sits flock".split())
DOES = set("""idle guard watch cheer shop pace ring stops graze wander sit cook pray craft fletch mourn hammer chop mine dig haul chant
    cast play shoot fish fear swap fly spar chase trade""".split())
REACT = set("watch cheer wave fist flinch cower snarl flee none".split())
RACES = set("HU BA ER EL HI DA HA DW TR OG HO GN".split())


def who(v):
    """Every model a scene names."""
    out = []
    for k in ("foes", "foe", "model", "models", "hero", "heroes", "who", "with", "chase", "crew"):
        x = v.get(k, [])
        out += [x] if isinstance(x, str) else x
    for r in v.get("roles", []):
        out += who(r)
    return out


class Files(unittest.TestCase):
    def each(self, check):
        for name, d in TRACKS.items():
            with self.subTest(track=name):
                check(name, d)

    def test_every_track_is_here(self):
        self.assertEqual(len(TRACKS), 18)

    def test_only_known_settings(self):
        def check(name, d):
            self.assertEqual(d["name"], name)
            self.assertFalse(set(d) - KEYS, "settings nothing reads")
            self.assertFalse(set(d["course"]) - COURSE, "course settings nothing reads")
            for k in ("title", "zone", "waypoints", "half_width", "course", "people", "npcs3d", "vignettes", "life"):
                self.assertIn(k, d)
        self.each(check)

    def test_waypoints(self):
        def check(_, d):
            wp = d["waypoints"]
            self.assertGreaterEqual(len(wp), 3)
            for a, b in zip(wp, wp[1:]):
                self.assertEqual(len(a), 2)
                self.assertNotEqual(a, b, "the same waypoint twice running")
            if not d.get("open"):
                self.assertNotEqual(wp[0], wp[-1], "a lap closes by itself")
            if "wp_z" in d:
                self.assertEqual(len(d["wp_z"]), len(wp))
            for b in d.get("bridges", []):
                self.assertFalse({"from", "to", "z"} - set(b))
        self.each(check)

    def test_skyway(self):
        import numpy as np
        from export_track import course_line

        cfg = TRACKS["airplane"]
        self.assertTrue(cfg["course"]["skyway"] and cfg["open"])
        self.assertTrue(cfg["start_index"] >= 17 and cfg["runout"] >= 16)
        waypoints = np.column_stack((cfg["waypoints"], cfg["wp_z"]))
        path = course_line({**cfg, "waypoints": waypoints})
        self.assertGreater(path[-1, 2] - path[0, 2], 1800)
        d = np.diff(path, axis=0)
        self.assertLess(abs(d[:, 2] / np.linalg.norm(d[:, :2], axis=1)).max(), 0.3)
        forward = d[:, :2] / np.linalg.norm(d[:, :2], axis=1)[:, None]
        self.assertLess(np.linalg.norm(np.diff(forward, axis=0), axis=1).max() * cfg["half_width"], 3)
        for sc in cfg["scenes"]:
            self.assertLess(np.linalg.norm(path - sc["at"], axis=1).min(), 200, sc["name"])

    def test_scenes(self):
        def check(_, d):
            titles = [v.get("title") for v in d["vignettes"] + d["life"]]
            self.assertEqual(len(titles), len(set(titles)), "two scenes with one title")
            for v in d["vignettes"]:
                self.assertIn(v["kind"], VIGNETTE)
                self.assertFalse(set(v) - PLACED - set(VIGNETTE[v["kind"]].split()), v.get("title"))
                if v["kind"] == "named":
                    self.assertIn(v["name"], [s["name"] for s in d["scenes"]])
            for v in d["life"]:
                self.assertIn(v["kind"], LIFE)
                self.assertFalse(set(v) - PLACED - LIFE_ALL - set(LIFE[v["kind"]].split()), v.get("title"))
                self.assertTrue(0 <= v.get("along", 0) <= 1, v.get("title"))
                self.assertTrue("along" in v or "at" in v, v.get("title"))
                for r in v.get("roles", []):
                    self.assertFalse(set(r) - ROLE, v["title"])
                    self.assertIn(r["does"], DOES, v["title"])
                    self.assertIn(r.get("react", "none"), REACT, v["title"])
                    if r.get("place") == "prop" or "prop" in r:
                        self.assertLess(r.get("prop", 0), len(v["props"]), v["title"])
        self.each(check)

    def test_every_zone_has_its_own_life(self):
        def check(_, d):
            kinds = {v["kind"] for v in d["life"]}
            self.assertFalse({"loop", "work", "watch", "story"} - kinds)
            self.assertTrue(kinds & {"duel", "chase", "trade", "ritual"}, "no conflict")
        self.each(check)

    def test_people(self):
        def check(_, d):
            for w in d["people"] + [w for v in d["vignettes"] + d["life"] for w in who(v)]:
                if not w.startswith("pc_"):
                    self.assertRegex(w, r"^[A-Z0-9]{3}(\.\d)?$")
                    continue
                m = re.fullmatch(r"pc_([A-Z]{2})[MF]_a(\d+)", w)
                self.assertTrue(m and m[1] in RACES, w)
                armor = int(m[2])
                self.assertTrue(armor <= 3 or (armor == 4 and m[1] == "HU") or (10 <= armor <= 16 and m[1] in ("HU", "ER", "HI", "DA", "GN")), w)
        self.each(check)


@unittest.skipUnless(eq("global_chr.s3d").exists(), "needs EverQuest's files")
class AgainstEverQuest(unittest.TestCase):
    def test_creatures_and_their_skins(self):
        from s3d import read_archive
        from eq_chr import Characters
        files, names = {}, {}
        for f in ("global_chr.s3d", "global2_chr.s3d"):      # the models every zone shares
            files[f], names[f] = {n.lower() for n in read_archive(eq(f))}, set(Characters(archive=eq(f)).names())
        home_of = lambda model, zone: next((z for z in (zone, "global_chr.s3d", "global2_chr.s3d") if model in names[z]), None)
        for name, d in TRACKS.items():
            home = {n["model"]: n["from"] for n in d["npcs3d"] if n.get("from")}
            skins = [(m, v) for m, v in d.get("skins", {}).items()] + [(n["model"], v) for n in d["npcs3d"] for v in n.get("variants", [])]
            named = [n["model"] for n in d["npcs3d"]] + [s["model"] for s in d.get("scenes", [])] + [w for v in d["vignettes"] + d["life"] for w in who(v) if not w.startswith("pc_")]
            skins += [(w[:3], int(w[4:])) for w in named if "." in w]
            for model in {w[:3] for w in named}:
                zone = home.get(model, d["zone"])
                if zone not in names:
                    files[zone] = {f.lower() for f in read_archive(eq(f"{zone}_chr.s3d"))}
                    names[zone] = set(Characters(zone).names())
                with self.subTest(track=name, model=model):
                    self.assertTrue(home_of(model, zone), "no such model in the zone's files, nor in the shared ones")
            for model, skin in skins:
                zone = home.get(model, d["zone"])
                with self.subTest(track=name, model=model, skin=skin):
                    self.assertTrue(skin == 0 or any(re.match(rf"{model.lower()}..{skin:02d}\d\d\.", f) for f in files[home_of(model, zone)]), "no such skin")

    def test_props(self):
        from s3d import read_archive
        from wld import Wld
        objects = {}
        for name, d in TRACKS.items():
            for p in [p for v in d["life"] for p in v.get("props", [])]:
                zone, _, model = p["model"].rpartition(":")
                zone = zone or d["zone"]
                if zone not in objects:
                    objects[zone] = set()
                    for f in (f"{zone}_obj.s3d", f"{zone}_2_obj.s3d"):
                        if eq(f).exists():
                            files = read_archive(eq(f))
                            wld = Wld(files[next(k for k in files if k.endswith(".wld"))])
                            objects[zone] |= {m["name"].replace("_DMSPRITEDEF", "") for m in wld.meshes()}
                with self.subTest(track=name, prop=p["model"]):
                    self.assertIn(model, objects[zone])


if __name__ == "__main__":
    unittest.main()
