"""Where EverQuest's tunes loop (midi_loop.py): it needs no EverQuest files - a little tune of our own goes through it."""
import struct
import unittest

import midi_loop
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


class Loop(unittest.TestCase):
    def test_hears_the_beat(self):
        beat, _, sure = midi_loop.find_beat(midi_loop.Score(tune()))
        self.assertAlmostEqual(beat, 0.5, delta=0.01)
        self.assertGreater(sure, 0.8)

    def test_loops_on_whole_bars(self):
        loop = midi_loop.loop_of(midi_loop.Score(tune()))
        self.assertTrue(loop.steady)
        self.assertEqual(loop.bars, 8)
        self.assertAlmostEqual(loop.seconds, 8 * 4 * loop.beat, delta=0.01)
        self.assertAlmostEqual(loop.start, 0, delta=0.01)

    def test_one_note_for_a_doubled_part(self):
        doubled = midi_loop.Score(tune(programs=((0, 48), (1, 48))))
        self.assertEqual(len(doubled.notes), len(midi_loop.Score(tune()).notes))


if __name__ == "__main__":
    unittest.main()
