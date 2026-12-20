"""Where an EverQuest tune loops: its beat and its bars, from the notes of its MIDI (xmi2mid.py).

Used by tools/export_music.py: `loop_of(Score(midi))` gives where the loop starts and how long it is.
"""
import struct
from collections import namedtuple

import numpy as np

TICKS = 120.0                      # xmi2mid.py writes EverQuest's 120 ticks a second
Loop = namedtuple("Loop", "start seconds bars beat steady")


def vlq(d, p):
    v = 0
    while True:
        b = d[p]
        p += 1
        v = (v << 7) | (b & 127)
        if not b & 128:
            return v, p



def read_midi(d):
    """One-track MIDI (xmi2mid.py) -> [(seconds, status, a, b)], length in seconds."""
    p = 14 + 8
    end = p + struct.unpack(">I", d[18:22])[0]
    t, out = 0, []
    while p < end:
        dt, p = vlq(d, p)
        t += dt
        s = d[p]
        p += 1
        if s == 0xFF:
            n, p = vlq(d, p + 1)
            p += n
        elif s in (0xF0, 0xF7):
            n, p = vlq(d, p)
            p += n
        elif s & 0xF0 in (0xC0, 0xD0):
            out.append((t / TICKS, s, d[p], 0))
            p += 1
        else:
            out.append((t / TICKS, s, d[p], d[p + 1]))
            p += 2
    return out, t / TICKS



class Score:
    """When each note of a tune starts and ends, how hard it is struck (and the drums')."""

    def __init__(self, data):
        events, self.length = read_midi(data)
        prog, vol, pedal, held, sounding = {}, {}, {}, {}, {}
        self.notes, self.drums = [], []
        for t, s, a, b in events:
            c, k = s & 15, s & 0xF0
            if k == 0xC0:
                prog[c] = a
            elif k == 0xB0:
                if a == 7:
                    vol[c] = b
                elif a == 64:
                    pedal[c] = b >= 64
                    if b < 64:
                        for n in held.pop(c, []):
                            n["end"] = min(t, n["start"] + 6)
            elif k == 0x90 and b:
                if c == 9:
                    self.drums.append((t, a, b / 127 * (vol.get(9, 100) / 127) ** 1.2))
                    continue
                n = dict(start=t, end=None, note=a, vel=(b / 127) ** 1.3, prog=prog.get(c, 0))
                old = sounding.pop((c, a), None)
                if old and old["end"] is None:
                    old["end"] = t
                sounding[c, a] = n
                self.notes.append(n)
            elif (k == 0x80 or k == 0x90) and c != 9:
                n = sounding.pop((c, a), None)
                if n and n["end"] is None:
                    if pedal.get(c):
                        held.setdefault(c, []).append(n)
                        n["end"] = min(self.length, t + 4)
                    else:
                        n["end"] = t
        for n in self.notes:
            n["end"] = max(n["start"] + 0.05, n["end"] if n["end"] is not None else self.length)
        # two channels with one part between them (EverQuest doubles its strings): one note
        seen, kept = set(), []
        for n in self.notes:
            key = (round(n["start"], 2), n["note"], n["prog"])
            if key not in seen:
                seen.add(key)
                kept.append(n)
        self.notes = kept


def find_beat(score):
    """(seconds a beat, time of a downbeat, how sure 0..1) from where the notes start."""
    t = np.array([n["start"] for n in score.notes] + [d[0] for d in score.drums])
    w = np.array([n["vel"] for n in score.notes] + [d[2] for d in score.drums]) ** 0.5
    if len(t) < 60:
        return None
    pull = lambda p: (w * np.exp(2j * np.pi * t / p)).sum() / w.sum()
    grid = np.exp(np.linspace(np.log(0.055), np.log(0.33), 24000))
    R = np.abs([pull(p) for p in grid])
    fine = grid[int(np.argmax(R))]
    sure = float(R.max())
    best = max((k for k in range(1, 17) if 0.36 <= fine * k <= 0.8), key=lambda k: abs(pull(fine * k)) * (1.15 if k in (2, 4, 8) else 1), default=4)
    beat = fine * best
    # the phase: of the fine grid first (it is the surest), then which of its lines is the beat, then the bar
    base = (np.angle(pull(fine)) / (2 * np.pi)) % 1 * fine
    low = np.array([1 + max(0, 55 - n["note"]) / 12 for n in score.notes] + [1.0] * len(score.drums)) * w
    on = lambda at, period: low[np.abs((t - at + period / 2) % period - period / 2) < fine * 0.3].sum()
    first = max(range(best), key=lambda k: on(base + k * fine, beat))
    bar = max(range(4), key=lambda k: on(base + first * fine + k * beat, 4 * beat))
    return beat, (base + first * fine + bar * beat) % (4 * beat), sure



def loop_of(score):
    """Where the tune loops: whole bars of it, from its first downbeat, when it keeps a beat; else from
    its first note to its last. (start, seconds, bars, seconds a beat, steady)"""
    found = find_beat(score)
    steady = bool(found and found[2] > 0.3)
    first = min(n["start"] for n in score.notes)
    last = max(min(n["end"], n["start"] + 4) for n in score.notes)
    if steady:
        beat, down, _ = found
        bpm = 60 / beat
        while bpm < 80:
            beat, bpm = beat / 2, bpm * 2
        start = down + np.floor((first - down) / (4 * beat) + 0.05) * 4 * beat
        bars = max(4, int(np.ceil((last - start) / (4 * beat) - 0.3)))
    else:                                                    # it floats: the rhythm brings its own pulse
        beat, start = 60 / 132, first
        bars = max(4, int(np.ceil((last - first) / (4 * beat) - 0.3)))
    return Loop(start, bars * 4 * beat, bars, beat, steady)

