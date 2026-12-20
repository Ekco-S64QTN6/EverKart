"""Creatures on the ground (export_npcs.sunk), on a made-up two-bone creature: no EverQuest files needed."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from export_npcs import sunk  # noqa: E402

STILL = np.array([0.0, 0, 0, 1])                          # (a quaternion, xyzw: no turn)
OVER = np.array([0.0, 1, 0, 0])                           # half a turn about y: upside down


class Sunk(unittest.TestCase):
    # a body 1 up from its feet, and a head on a bone 2 over it
    PARENTS = [-1, 0]
    JOINTS = np.array([0, 0, 1])
    LOCAL = np.array([[0.0, 0, -1, 1], [0, 0, 1, 1], [0, 0, 0.5, 1]])
    HEAD = (STILL, np.array([0.0, 0, 2]))

    def clip(self, *heights, turn=STILL):
        return [[(turn, np.array([0.0, 0, h])) for h in heights], [self.HEAD]]

    def deep(self, *a, **k):
        return np.round(sunk(self.clip(*a, **k), self.PARENTS, self.JOINTS, self.LOCAL, 0.0), 6).tolist()

    def test_standing(self):
        self.assertEqual(self.deep(1.0), [0])

    def test_drawn_under_the_ground(self):
        self.assertEqual(self.deep(-1.0, 0.5, 1.0), [2, 0.5, 0])

    def test_in_the_air_stays_there(self):
        self.assertEqual(self.deep(8.0), [0])

    def test_the_bones_below_count(self):
        self.assertEqual(self.deep(2.0, turn=OVER), [0.5])           # head down: the head is the lowest


if __name__ == "__main__":
    unittest.main()
