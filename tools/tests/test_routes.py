"""The route planner on small made-up zones: no EverQuest files needed.

    python3 -m unittest discover -s tools/tests -t tools
"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from export_gltf import comes_off  # noqa: E402
from export_track import WallMap, check_line, gap_points, round_corners  # noqa: E402
from navgrid import LEVEL, NavGrid, RouteError  # noqa: E402


class Zone:
    """A zone made of flat floors and upright walls (EverQuest's axes and winding)."""

    def __init__(self):
        self.v, self.t = [], []

    def quad(self, a, b, c, d):
        k = len(self.v)
        self.v += [a, b, c, d]
        self.t += [(k, k + 2, k + 1), (k, k + 3, k + 2)]
        return self

    def floor(self, x0, y0, x1, y1, z=0.0, z1=None):
        """Level, or a ramp along x from z to z1."""
        e = z if z1 is None else z1
        return self.quad((x0, y0, z), (x1, y0, e), (x1, y1, e), (x0, y1, z))

    def wall(self, x0, y0, x1, y1, z0=0.0, z1=30.0):
        return self.quad((x0, y0, z0), (x1, y1, z0), (x1, y1, z1), (x0, y0, z1))

    def arrays(self):
        return np.array(self.v, np.float32), np.array(self.t, np.int64)

    def grid(self, **kw):
        v, t = self.arrays()
        return NavGrid(v, t, (v[:, :2].min(0) - 20, v[:, :2].max(0) + 20), **kw)


class Connectivity(unittest.TestCase):
    def test_connected_lap(self):
        g = Zone().floor(0, 0, 300, 300).grid()
        pts, legs = g.route([(50, 50), (250, 50), (250, 250), (50, 250)])
        self.assertEqual(len(legs), 4)
        self.assertFalse(any(leg["squeezed"] for leg in legs))
        self.assertLess(np.linalg.norm(np.diff(pts[:, :2], axis=0), axis=1).max(), 8)   # no jump anywhere

    def test_wall_between_is_not_driven_through(self):
        z = Zone().floor(0, 0, 400, 200).wall(200, -10, 200, 210)
        with self.assertRaises(RouteError) as e:
            z.grid().route([(100, 100), (300, 100)], closed=False)
        self.assertIn("300", str(e.exception))

    def test_names_the_leg_that_fails(self):
        # two yards that touch only at a corner: one floor on the map, no way for a kart
        z = Zone().floor(0, 0, 98, 98).floor(101, 101, 200, 200)
        with self.assertRaises(RouteError) as e:
            z.grid().route([(40, 40), (80, 80), (160, 160)], closed=False)
        self.assertEqual(len(e.exception.problems), 1)
        self.assertTrue(e.exception.problems[0].startswith("leg 1 -> 2"))

    def test_a_drop_is_not_a_way_back(self):
        z = Zone().floor(0, 0, 200, 200).floor(200, 0, 400, 200, -10)
        with self.assertRaises(RouteError) as e:
            z.grid().route([(100, 100), (300, 100)], z_hints=[0, 0])
        self.assertIn("waypoint 1 (300, 100)", str(e.exception))

    def test_hole_in_the_floor_is_not_crossed(self):
        z = Zone().floor(0, 0, 150, 200).floor(250, 0, 400, 200)
        with self.assertRaises(RouteError) as e:
            z.grid().route([(60, 100), (120, 100), (330, 100)], closed=False)
        self.assertIn("waypoint 2", str(e.exception))

    def test_a_bridge_asked_for_crosses_the_hole(self):
        z = Zone().floor(0, 0, 150, 200).floor(250, 0, 400, 200)
        pts, legs = z.grid().route([(60, 100), (330, 100)], closed=False, links=[((140, 100), (260, 100))])
        self.assertEqual(len(legs), 1)
        hole = pts[(pts[:, 0] > 152) & (pts[:, 0] < 248)]
        self.assertEqual(len(hole), 0)                                     # (straight from one end to the other)
        self.assertLess(abs(pts[:, 1] - 100).max(), 20)

    def test_a_bridge_needs_floor_at_both_ends(self):
        z = Zone().floor(0, 0, 150, 200).floor(250, 0, 400, 200)
        with self.assertRaises(RouteError) as e:
            z.grid().route([(60, 100), (120, 100)], closed=False, links=[((140, 100), (200, 100))])
        self.assertIn("bridge end (200, 100)", str(e.exception))

    def test_waypoint_off_the_floor(self):
        with self.assertRaises(RouteError) as e:
            Zone().floor(0, 0, 200, 200).grid().route([(50, 50), (150, 50), (500, 150)])
        self.assertIn("waypoint 2 (500, 150)", str(e.exception))

    def test_a_squeeze_is_reported(self):
        # two halls joined by a doorway one cell wide
        z = Zone().floor(0, 0, 100, 100).floor(100, 48, 120, 52).floor(120, 0, 220, 100)
        _, legs = z.grid().route([(50, 50), (170, 50)], closed=False)
        self.assertTrue(legs[0]["squeezed"])
        self.assertTrue(90 <= legs[0]["at"][0] <= 130)


class Hills(unittest.TestCase):
    def test_goes_round_a_hill_when_asked_to(self):
        # a steep-sided ridge across the straight way, with a level way round its end
        z = Zone().floor(0, 0, 150, 300).floor(250, 0, 400, 300).floor(150, 240, 250, 300)
        z.floor(150, 0, 200, 240, 0, 32).floor(200, 0, 250, 240, 32, 0)
        climb = lambda **kw: np.ptp(z.grid(**kw).route([(60, 60), (340, 60)], closed=False)[0][:, 2])
        self.assertGreater(climb(), 25)
        self.assertLess(climb(gentle=8), 2)


class Levels(unittest.TestCase):
    def city(self):
        """A city's streets, a second storey and the zone's ceiling, each a whole floor over the last
        (the Plane of Hate, whose lap was once planned on its ceiling)."""
        return Zone().floor(0, 0, 400, 400, 0).floor(0, 0, 400, 400, 96).floor(0, 0, 400, 400, 192)

    WP = [(60, 60), (340, 60), (340, 340), (60, 340)]

    def test_a_named_height_picks_its_floor(self):
        for z in (0, 96, 192):
            pts, _ = self.city().grid().route(self.WP, z_hints=[z] * 4)
            self.assertTrue(np.allclose(pts[:, 2], z), f"asked for {z}, got {set(pts[:, 2])}")

    def test_unnamed_it_takes_the_upper_and_says_so(self):
        g = self.city().grid()
        pts, _ = g.route(self.WP)
        self.assertTrue(np.allclose(pts[:, 2], 192))
        self.assertEqual(g.floors, [0, 96, 192])

    def test_a_height_with_no_floor(self):
        with self.assertRaises(RouteError) as e:
            self.city().grid().route(self.WP, z_hints=[0, 0, 50, 0])
        self.assertIn("asks for the floor at z 50 but lands at z 0", str(e.exception))

    def test_floors_not_joined(self):
        with self.assertRaises(RouteError):
            self.city().grid().route(self.WP, z_hints=[0, 0, 96, 96])

    def test_a_ramp_joins_two_floors(self):
        z = Zone().floor(0, 0, 100, 100, 0).floor(100, 0, 300, 100, 0, 60).floor(300, 0, 400, 100, 60)
        pts, _ = z.grid().route([(50, 50), (350, 50)], z_hints=[0, 60], closed=False)
        self.assertLess(abs(np.diff(pts[:, 2])).max(), LEVEL)
        self.assertAlmostEqual(pts[-1, 2], 60, delta=1)


class FinishedLine(unittest.TestCase):
    """check_line: the line as it is after smoothing, against what stands in the zone."""
    LINE = np.stack([np.arange(0, 200, 5.0), np.full(40, 50.0)], axis=1)
    never = staticmethod(lambda x, y, z: False)

    def kinds(self, z=None, stops=None, floor=lambda x, y: [0.0], decks=()):
        z = np.zeros(len(self.LINE)) if z is None else z
        return [(k, i0, i1) for k, i0, i1, _ in check_line(self.LINE, z, stops or {}, floor, decks=decks, closed=False)]

    def test_clear_road(self):
        self.assertEqual(self.kinds(stops={"a wall": self.never}), [])

    def test_wall_across(self):
        z = Zone().floor(-20, 0, 220, 100).wall(102, 0, 102, 100)
        v, t = z.arrays()
        hit = WallMap(z.grid(), v, t, self.LINE).hit
        self.assertEqual(self.kinds(stops={"a wall": hit}), [("wall", 20, 20)])

    def test_no_floor(self):
        issues = self.kinds(floor=lambda x, y: [] if 80 < x < 120 else [0.0])
        self.assertEqual([k for k, *_ in issues], ["floor"])

    def test_wrong_level(self):
        self.assertEqual([k for k, *_ in self.kinds(z=np.full(40, 96.0))], ["floor"])

    def test_a_deck_needs_no_floor(self):
        self.assertEqual(self.kinds(floor=lambda x, y: [], decks=range(40)), [])

    def test_cliff(self):
        z = np.clip((self.LINE[:, 0] - 60) * 1.5, 0, 90)
        self.assertEqual([k for k, *_ in self.kinds(z=z, floor=lambda x, y: [float(np.clip((x - 60) * 1.5, 0, 90))])], ["climb"])

    def test_gap_points(self):
        cfg = {"bridges": [{"from": [50, 50], "to": [100, 50], "z": 0, "gap": True}, {"from": [150, 50], "to": [180, 50], "z": 9}]}
        self.assertEqual(gap_points(cfg, self.LINE), set(range(8, 23)))


class Corners(unittest.TestCase):
    """A hairpin round the end of a thin wall: floor both sides of it, so only the wall itself says no."""

    def setUp(self):
        self.z = Zone().floor(0, 0, 400, 200).wall(0, 100, 300, 100)
        self.g = self.z.grid()
        self.line = np.array([*[(x, 88.0) for x in range(60, 313, 6)], (314.0, 94.0), (314.0, 100.0), (314.0, 106.0),
                              *[(x, 112.0) for x in range(312, 59, -6)]])
        self.walls = WallMap(self.g, *self.z.arrays(), self.line)

    def crossings(self, xy):
        return [f for f in check_line(xy, np.zeros(len(xy)), {"a wall": self.walls.hit}, lambda x, y: [0.0], closed=False) if f[0] == "wall"]

    def test_never_rounded_through_the_wall(self):
        self.assertEqual(self.crossings(self.line), [])
        self.assertTrue(self.crossings(round_corners(self.line, self.g, False, 50)))     # what it did: the floor alone let it
        xy = round_corners(self.line, self.g, False, 50, solid=lambda i, x, y: self.walls.hit(x, y, 0.0))
        self.assertEqual(self.crossings(xy), [])


class Walls(unittest.TestCase):
    def test_near_the_line_it_is_every_wall(self):
        rng = np.random.default_rng(3)
        z = Zone().floor(0, 0, 400, 400)
        for x, y, a in zip(rng.uniform(0, 400, 220), rng.uniform(0, 400, 220), rng.uniform(0, 6.28, 220)):
            z.wall(x, y, x + 25 * np.cos(a), y + 25 * np.sin(a), 0, rng.uniform(4, 30))
        v, t = z.arrays()
        g, line = z.grid(), np.stack([np.arange(50, 350, 5.0), np.full(60, 200.0)], axis=1)
        near = WallMap(g, v, t, line, reach=30.0)
        everywhere = WallMap(g, v, t, np.array([[x, y] for x in range(0, 401, 20) for y in range(0, 401, 20)], float))
        hits = 0
        for x, y in np.stack([rng.uniform(50, 345, 4000), rng.uniform(172, 228, 4000)], axis=1):
            self.assertEqual(near.hit(x, y, 0.0), everywhere.hit(x, y, 0.0))
            hits += near.hit(x, y, 0.0)
        self.assertGreater(hits, 20)


class Trees(unittest.TestCase):
    """What comes off a road is decided once (export_gltf.comes_off): the zone is drawn without it and the
    road's width measured without it."""
    LINE = np.stack([np.arange(0, 400, 5.0), np.full(80, 100.0)], axis=1)

    def zone(self, *trees):
        """trees: (x, y, half size, stays on a road or not), each a post 20 high, on one big floor."""
        z = Zone().floor(0, 0, 400, 200)
        part, at, fixed = [-1, -1], [], []
        for k, (x, y, r, stays) in enumerate(trees):
            z.wall(x - r, y - r, x + r, y + r, 0, 20)
            part += [k, k]
            at.append((x, y, 0.0))
            fixed.append(stays)
        v, t = z.arrays()
        return z, {"verts": v, "tris": t, "tri_part": np.array(part), "obj_at": np.array(at, float).reshape(-1, 3), "obj_fixed": np.array(fixed, bool)}

    def test_what_comes_off(self):
        _, col = self.zone((100, 110, 2, False), (200, 110, 2, True), (300, 150, 2, False), (350, 148, 20, False))
        off = comes_off(col, self.LINE, np.zeros(80), 20)
        self.assertEqual(off.tolist(), [False, False,        # the zone's own floor
                                        True, True,          # a tree on the road
                                        False, False,        # architecture stays
                                        False, False,        # a tree well off it
                                        True, True])         # rooted off it, reaching over it

    def test_nothing_placed(self):
        _, col = self.zone()
        self.assertEqual(comes_off(col, self.LINE, np.zeros(80), 20).tolist(), [False, False])

    def test_another_floor(self):
        _, col = self.zone((100, 110, 2, False))
        self.assertFalse(comes_off(col, self.LINE, np.full(80, 90.0), 20).any())


if __name__ == "__main__":
    unittest.main()
