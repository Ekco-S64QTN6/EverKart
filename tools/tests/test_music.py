"""The 16-bit arranger: it needs no EverQuest files - a little tune of our own goes through it."""
import struct
import unittest

import numpy as np

import retro_synth
import xmi2mid


def vlq(v):
    return xmi2mid.write_vlq(v)


def tune(bars=8, beat=60, programs=((0, 48), (1, 33))):
    """A MIDI file as xmi2mid.py writes them (120 ticks a second): a melody in eighths over a bass."""
    events = [(0, bytes([0xC0 | c, p])) for c, p in programs]
    for b in range(bars * 8):
        t, n = b * beat // 2, 60 + (0, 4, 7, 12, 7, 4, 2, 5)[b % 8]
        events += [(t, bytes([0x90, n, 100 if b % 2 == 0 else 70])), (t + beat // 2 - 4, bytes([0x80, n, 0]))]
        if b % 8 == 0:
            events += [(t, bytes([0x91, 36 + (b // 8 % 4) * 2, 110])), (t + beat * 4 - 6, bytes([0x81, 36 + (b // 8 % 4) * 2, 0]))]
    events.sort(key=lambda e: (e[0], e[1][0] & 0xF0 != 0x80))
    track, last = bytearray(b"\x00\xff\x51\x03\x07\xa1\x20"), 0
    for t, ev in events:
        track += vlq(t - last) + ev
        last = t
    track += b"\x00\xff\x2f\x00"
    return b"MThd" + struct.pack(">IHHH", 6, 0, 1, 60) + b"MTrk" + struct.pack(">I", len(track)) + bytes(track)


class Arranger(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.midi = tune()
        cls.sound, cls.facts = retro_synth.arrange(cls.midi)

    def test_hears_the_beat(self):
        beat, _, sure = retro_synth.find_beat(retro_synth.Score(self.midi))
        self.assertAlmostEqual(beat, 0.5, delta=0.01)
        self.assertGreater(sure, 0.8)

    def test_loops_on_whole_bars(self):
        self.assertTrue(self.facts["steady"])
        self.assertEqual(self.facts["bars"], 8)
        self.assertAlmostEqual(len(self.sound) / retro_synth.SR, 8 * 4 * 60 / self.facts["bpm"], delta=0.01)

    def test_no_click_where_it_loops(self):
        step = np.abs(np.diff(self.sound, axis=0)).max()
        self.assertLess(np.abs(self.sound[0] - self.sound[-1]).max(), step)

    def test_sound_all_the_way_through(self):
        second = retro_synth.SR
        for i in range(0, len(self.sound) - second, second):
            self.assertGreater(np.sqrt((self.sound[i:i + second] ** 2).mean()), 0.005, f"silent at {i // second} s")
        self.assertTrue(np.isfinite(self.sound).all())

    def test_the_same_tune_every_time(self):
        again, _ = retro_synth.arrange(self.midi)
        self.assertTrue(np.array_equal(self.sound, again))

    def test_every_instrument_and_drum_makes_a_sound(self):
        score, rng = retro_synth.Score(self.midi), np.random.default_rng(0)
        for p in range(128):
            n = dict(start=0, end=0.4, note=60, vel=1, ch=5, prog=p, pan=0)
            v = retro_synth.voice(n, score, 1.0, rng)
            self.assertTrue(0.005 < np.abs(v).max() < 6, f"program {p}: {np.abs(v).max()}")
        for k in range(27, 88):
            self.assertGreater(np.abs(retro_synth.drum(k)).max(), 0.05, f"drum {k}")

    def test_never_more_voices_than_the_chip_has(self):
        notes = [dict(start=0.0, end=2.0, note=40 + 3 * i, vel=0.5, ch=0, prog=0, pan=0) for i in range(14)]
        kept = retro_synth.limit_voices(notes)
        self.assertLessEqual(sum(n["end"] > 0.5 for n in kept), retro_synth.VOICES)
        self.assertTrue(any(n["note"] == 40 for n in kept) and any(n["note"] == 79 for n in kept))


if __name__ == "__main__":
    unittest.main()
