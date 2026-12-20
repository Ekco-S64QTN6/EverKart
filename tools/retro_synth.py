"""A 16-bit console's sound chip, near enough, to play EverQuest's zone music on.

Eight voices of short looped waveforms at 32 kHz, each with an attack and a decay, an echo over the
lot - and a rhythm section, so a tune written for walking about carries a race. The melody, the
harmony and the parts are EverQuest's (the notes of the zone's own .xmi); every sound is made here,
from sums of sines and filtered noise: no samples, no soundfont, nothing of anybody else's.

Used by tools/export_music.py; `arrange(midi_bytes)` gives the loop as samples. The same notes give
the same samples every time.
"""
import functools
import struct
from collections import namedtuple

import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt

SR = 32000
TICKS = 120.0                      # xmi2mid.py writes EverQuest's 120 ticks a second
VOICES = 8
PACE = 112                         # beats a minute a race wants at least


# --- the notes -------------------------------------------------------------------------------------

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
    """The notes of a tune, and each channel's volume, place and bend over time."""

    def __init__(self, data):
        events, self.length = read_midi(data)
        prog, vol, pan, pedal, held = {}, {}, {}, {}, {}
        self.curves = {}                       # (channel, "bend" | "vol") -> [(time, value)]
        self.notes, self.drums = [], []
        sounding = {}
        for t, s, a, b in events:
            c, k = s & 15, s & 0xF0
            if k == 0xC0:
                prog[c] = a
            elif k == 0xE0:
                self.curves.setdefault((c, "bend"), []).append((t, (((b << 7) | a) - 8192) / 8192 * 2))
            elif k == 0xB0:
                if a == 7:
                    vol[c] = b
                    self.curves.setdefault((c, "vol"), []).append((t, (b / 127) ** 1.6))
                elif a == 10:
                    pan[c] = b
                elif a == 64:
                    pedal[c] = b >= 64
                    if b < 64:
                        for n in held.pop(c, []):
                            n["end"] = min(t, n["start"] + 6)
            elif k == 0x90 and b:
                if c == 9:
                    self.drums.append((t, a, b / 127 * (vol.get(9, 100) / 127) ** 1.2))
                    continue
                n = dict(start=t, end=None, note=a, vel=(b / 127) ** 1.3, ch=c, prog=prog.get(c, 0), pan=(pan.get(c, 64) - 64) / 64)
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
        # two channels with one part between them (EverQuest doubles its strings): one voice plays it
        seen, kept = set(), []
        for n in self.notes:
            key = (round(n["start"], 2), n["note"], n["prog"])
            if key not in seen:
                seen.add(key)
                kept.append(n)
        self.notes = kept

    def curve(self, ch, kind, times, default):
        pts = self.curves.get((ch, kind))
        if not pts:
            return default
        ts, vs = np.array(pts).T
        i = np.searchsorted(ts, times, "right") - 1
        return np.where(i < 0, vs[0] if kind == "vol" else default, vs[np.maximum(i, 0)])


# --- the beat --------------------------------------------------------------------------------------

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


# --- the instruments: the partials of one cycle, bright and dark, and how a note starts and dies ---

def falling(n, power):
    return [1 / k ** power for k in range(1, n + 1)]


CLARINET = [1, .04, .62, .05, .38, .05, .2, .03, .1]
#              bright partials                                 dark partials      attack decay sustain release  vibrato  breath  gain
PATCHES = {
    "strings": (falling(16, 1.0),                              falling(10, 1.7),   .07,  .6,   .85,   .28,     .10,    0,    .62),
    "solo":    ([1, .8, .7, .6, .3, .34, .2, .16, .12, .08],   falling(8, 1.6),    .05,  .5,   .85,   .16,     .16,    .01,  .7),
    "brass":   ([1, .95, .85, .7, .55, .42, .3, .22, .15, .1], falling(6, 1.9),    .03,  .25,  .75,   .12,     .05,    0,    .72),
    "reed":    ([.6, 1, .85, .5, .36, .28, .16, .1],           [.8, .8, .4, .2],   .03,  .4,   .85,   .1,      .12,    .01,  .62),
    "clarinet": (CLARINET,                                     CLARINET[:5],       .035, .4,   .85,   .1,      .08,    .01,  .72),
    "flute":   ([1, .4, .16, .06, .03],                        [1, .2, .05],       .045, .4,   .9,    .12,     .16,    .05,  .85),
    "pluck":   (falling(14, 1.05),                             falling(5, 1.8),    .002, .9,   0,     .25,     0,      .02,  .8),
    "piano":   ([1, .62, .4, .32, .16, .14, .08, .06, .04],    [1, .4, .15, .05],  .002, 1.6,  0,     .22,     0,      .01,  .8),
    "bell":    ([1, .1, .55, .42, .06, .3, .05, .16, .02, .1], [1, 0, .3, .12],    .002, 1.9,  0,     .7,      0,      0,    .6),
    "mallet":  ([1, 0, .12, .45, 0, 0, 0, 0, 0, .16],          [1, 0, .02, .1],    .002, .7,   0,     .2,      0,      .02,  .85),
    "organ":   ([1, .7, .5, .35, .1, .25, .05, .2],            [1, .7, .4, .3],    .01,  .5,   .95,   .07,     .04,    0,    .5),
    "bass":    ([1, .75, .5, .36, .24, .15, .09, .05],         [1, .5, .18, .06],  .004, 1.1,  .25,   .09,     0,      .01,  1.0),
    "pad":     (falling(9, 1.3),                               falling(6, 1.8),    .22,  1.5,  .85,   .6,      .06,    0,    .5),
    "lead":    ([np.sin(np.pi * k / 4) / k * 1.41 for k in range(1, 17)], falling(8, 1.5), .006, .4, .75, .09, .08,   0,    .5),
    "drum":    ([1, .25, .1],                                  [1, .1],            .002, .55,  0,     .3,      0,      .12,  1.1),
    "wind":    ([0],                                           [0],                .4,   2.0,  .8,    .8,      0,      1.0,  .3),
    "choir":   (None,                                          None,               .12,  1.0,  .9,    .35,     .14,    .015, .62),
}


def patch_of(p):
    """The instrument a General MIDI program is played on."""
    for top, name in ((8, "piano"), (10, "bell"), (14, "mallet"), (16, "bell"), (24, "organ"), (32, "pluck"), (40, "bass"), (44, "solo"),
                      (45, "strings"), (47, "pluck"), (48, "drum"), (52, "strings"), (55, "choir"), (56, "strings"), (64, "brass"), (71, "reed"),
                      (72, "clarinet"), (80, "flute"), (88, "lead"), (91, "pad"), (92, "choir"), (96, "pad"), (98, "pad"), (99, "bell"), (101, "pad"),
                      (102, "choir"), (104, "pad"), (109, "pluck"), (112, "reed"), (114, "bell"), (119, "drum"), (128, "wind")):
        if p < top:
            return name
    return "piano"


@functools.lru_cache(maxsize=None)
def cycle(name, dark, octave):
    """One cycle of an instrument's waveform, its partials below the chip's 16 kHz; a little of the
    last point over the end for the interpolation."""
    f = 440 * 2 ** ((octave * 4 + 4 - 69) / 12)
    if name == "choir":                              # a voice's "aah": the partials near its formants are the loud ones
        k = np.arange(1, 33)
        amp = sum(g * np.exp(-((k * f - c) / w) ** 2) for c, w, g in ((700, 220, 1), (1150, 260, .6), (2600, 400, .16)))
        amp = amp * (0.5 if dark else 1) + 0.35 / k ** (2.2 if dark else 1.6)
    else:
        amp = np.array(PATCHES[name][1 if dark else 0], float)
    x = np.arange(257) / 256 * 2 * np.pi
    wave = sum((a * np.sin((i + 1) * x + i * 0.7) for i, a in enumerate(amp) if (i + 1) * f < SR * 0.44), np.zeros(257))
    return (wave / max(1e-9, np.sqrt((wave[:-1] ** 2).mean()) * 1.6)).astype(np.float32)


def read_wave(table, phase):
    x = (phase % 1.0) * 256
    i = x.astype(np.int32)
    f = x - i
    return table[i] * (1 - f) + table[i + 1] * f


def envelope(n, hold, a, d, s, r):
    """Attack, decay to the sustain level, release from `hold` seconds on: n samples."""
    t = np.arange(n) / SR
    up = np.minimum(1, t / a)
    body = s + (1 - s) * np.exp(-np.maximum(0, t - a) / (d * 0.45))
    e = up * body
    h = min(n, int(hold * SR))
    if h < n:
        e[h:] = (e[h - 1] if h else 1) * np.exp(-(t[h:] - t[h]) / (r * 0.35))
    return e


def voice(n, score, warp, rng):
    """One note: mono samples."""
    name = patch_of(n["prog"])
    _, _, a, d, s, r, vib, breath, gain = PATCHES[name]
    hold = max(0.04, (n["end"] - n["start"]) / warp)
    if not s:
        hold = max(hold, 0.12)
    m = int((hold + r * (1.0 if not n.get("cut") else 0.08)) * SR) + 1
    t = np.arange(m) / SR
    src = n["start"] + t * warp
    bend = score.curve(n["ch"], "bend", src, 0.0)
    wob = vib * np.sin(2 * np.pi * 5.6 * t) * np.clip((t - 0.22) / 0.3, 0, 1)
    f = 440 * 2 ** ((n["note"] + bend + wob - 69) / 12)
    if name == "drum":                               # a skin: the pitch drops as it is struck
        f = f * (1 + 0.7 * np.exp(-t / 0.02))
    phase = np.cumsum(f) / SR
    octave = int(np.clip((n["note"] + np.max(bend)) // 4, 0, 31))
    bright = np.exp(-t / (0.18 if not s else 0.5)) * (0.4 + 0.6 * n["vel"]) if name != "pad" else 0.5 - 0.5 * np.cos(2 * np.pi * 0.13 * t)
    if s and name != "pad":
        bright = 0.35 + 0.65 * bright
    out = read_wave(cycle(name, False, octave), phase) * bright + read_wave(cycle(name, True, octave), phase) * (1 - bright)
    if breath:
        hiss = rng.standard_normal(m)
        if name == "wind":                           # surf, wind: noise that swells, its colour from the note
            lo = 200 * 2 ** (n["note"] / 24)
            hiss = sosfilt(butter(2, [lo, min(12000, lo * 4)], "band", fs=SR, output="sos"), hiss) * 2.2
            out = hiss * (0.7 + 0.3 * np.sin(2 * np.pi * 0.31 * t))
        else:
            hiss = sosfilt(butter(2, 1800, "high", fs=SR, output="sos"), hiss)
            out = out + hiss * breath * (1 if s else np.exp(-t / 0.015) * 4)
    out = out * envelope(m, hold, a, d, s, r) * gain * n["vel"] * score.curve(n["ch"], "vol", src, (100 / 127) ** 1.6)
    k = min(m, 64)
    out[-k:] *= np.linspace(1, 0, k)                 # never a click at the end
    return out


# --- the drums -------------------------------------------------------------------------------------

@functools.lru_cache(maxsize=None)
def drum(key):
    """A drum of the General MIDI kit, made from scratch."""
    rng = np.random.default_rng(key)
    T = lambda s: np.arange(int(s * SR)) / SR
    noise = lambda t, lo, hi=None: sosfilt(butter(2, [lo, hi] if hi else lo, "band" if hi else "high", fs=SR, output="sos"), rng.standard_normal(len(t)))
    ring = lambda t, *fs: sum(np.sign(np.sin(2 * np.pi * f * t)) for f in fs) / len(fs)
    if key in (35, 36):
        t = T(.26)
        return np.sin(2 * np.pi * np.cumsum(46 + 130 * np.exp(-t / .022)) / SR) * np.exp(-t / .085) * 1.25 + noise(t, 1500) * np.exp(-t / .004) * .25
    if key in (37, 38, 39, 40, 25, 31, 32):
        t = T(.24)
        return np.sin(2 * np.pi * 186 * t) * np.exp(-t / .05) * .55 + noise(t, 1400, 11000) * np.exp(-t / .075) * .85
    if key in (42, 44, 69, 70, 82, 27, 28, 29):
        t = T(.09)
        return noise(t, 7500) * np.exp(-t / .02) * .75
    if key in (46, 54):
        t = T(.3)
        return (noise(t, 7000) * .6 + ring(t, 5200, 7100, 8300) * .12) * np.exp(-t / .08)
    if key in (49, 52, 55, 57):
        t = T(1.7)
        return noise(t, 4200) * np.exp(-t / .42) * .7 * (1 - .4 * np.exp(-t / .01))
    if key in (51, 53, 59):
        t = T(.7)
        return (noise(t, 6500) * .3 + ring(t, 3150, 4730, 6110) * .12) * np.exp(-t / .2)
    if key in (41, 43, 45, 47, 48, 50):
        t = T(.4)
        f = 70 + (key - 41) * 14
        return np.sin(2 * np.pi * np.cumsum(f * (1 + .8 * np.exp(-t / .03))) / SR) * np.exp(-t / .13) + noise(t, 900) * np.exp(-t / .006) * .2
    if key in (60, 61, 62, 63, 64, 65, 66):
        t = T(.22)
        f = {60: 420, 61: 310, 62: 360, 63: 270, 64: 200, 65: 520, 66: 350}[key]
        return np.sin(2 * np.pi * np.cumsum(f * (1 + .25 * np.exp(-t / .012))) / SR) * np.exp(-t / (.03 if key == 62 else .07)) * .9
    if key in (75, 76, 77, 30):
        t = T(.09)
        return np.sin(2 * np.pi * {75: 2450, 76: 1250, 77: 900, 30: 1800}[key] * t) * np.exp(-t / .018) * .7
    if key in (80, 81, 84, 34, 33):
        t = T(1.2 if key != 80 else .2)
        return (np.sin(2 * np.pi * 4850 * t) + .6 * np.sin(2 * np.pi * 7310 * t)) * np.exp(-t / (.35 if key != 80 else .05)) * .3
    if key in (56, 67, 68):
        t = T(.28)
        f = {56: 560, 67: 900, 68: 690}[key]
        return ring(t, f, f * 1.48) * np.exp(-t / .07) * .4
    t = T(.14)
    return noise(t, 3000) * np.exp(-t / .035) * .4


DRUM_PAN = {42: .25, 44: .25, 46: .25, 49: -.35, 57: .35, 51: .35, 70: -.3, 82: -.3, 54: .3}


def groove(score, beat, bars, strength):
    """The rhythm section a race wants, where the tune has none of its own: kick, backbeat, hats, a fill
    every eighth bar - and a pulsing bass on the tune's own roots where its low end only drones.
    [(seconds, key, level)], [(seconds, note, level)] in the loop's own time (0 = its first downbeat)."""
    own = [k for _, k, _ in score.drums]
    has = lambda *ks: sum(own.count(k) for k in ks) > max(8, bars * 0.8)
    hits = []
    kick, snare, hats = not has(35, 36), not has(38, 40), not has(42, 44, 46, 51, 54, 70, 69, 82)
    for b in range(bars):
        fill = b % 8 == 7
        at = lambda q: (b * 4 + q) * beat
        if kick:
            hits += [(at(q), 36, v) for q, v in ((0, 1), (1.5, .55), (2, .85), *(((3.5, .6),) if b % 2 else ()))]
        if snare:
            hits += [(at(q), 38, v) for q, v in ((1, .8), (3, .85))]
        if hats:
            hits += [(at(q / 2), 46 if q == 7 and not fill and b % 4 == 3 else 42, .42 if q % 2 else .6) for q in range(8)]
        if fill and (kick or snare):
            hits += [(at(2 + q / 4), k, .5 + q * .05) for q, k in ((1, 48), (3, 47), (5, 45), (6, 43), (7, 41))]
        if b % 8 == 0 and b and (kick or snare):
            hits.append((at(0), 49, .4))
    return [(t, k, v * strength) for t, k, v in hits]


def bass_line(score, beat, bars, start, warp):
    """Eighths on the lowest note sounding, for a tune whose low end stands still."""
    low = [n for n in score.notes if n["note"] < 55]
    if len(low) > score.length * 1.2:
        return []
    out, root = [], None
    for q in range(bars * 8):
        t = start + q * beat / 2 * warp
        under = [n["note"] for n in score.notes if n["start"] <= t + .05 and n["end"] > t + .02]
        if under and (root is None or q % 4 == 0):
            root = 33 + (min(under) - 33) % 12
        if root is not None:
            out.append((q * beat / 2, root + (12 if q % 8 == 7 else 0), .75 if q % 2 == 0 else .55))
    return out


# --- the arrangement ------------------------------------------------------------------------------

Loop = namedtuple("Loop", "start seconds bars beat steady")


def limit_voices(notes):
    """No more than the chip's voices at once: the top line and the bass stay, the rest by loudness."""
    active = []
    for n in sorted(notes, key=lambda n: (n["start"], -n["note"])):
        active = [m for m in active if m["end"] > n["start"]]
        active.append(n)
        if len(active) > VOICES:
            hi, lo = max(active, key=lambda m: m["note"]), min(active, key=lambda m: m["note"])
            out = min((m for m in active if m is not hi and m is not lo), key=lambda m: m["vel"] - (n["start"] - m["start"]) * 0.15)
            out["end"], out["cut"] = max(out["start"] + 0.04, min(out["end"], n["start"])), True
            active.remove(out)
    return [n for n in notes if n["end"] - n["start"] > 0.03]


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


def arrange(midi, drive=1.0):
    """The tune as a loop: (samples [n, 2] at SR, facts)."""
    score = Score(midi)
    rng = np.random.default_rng(len(midi))
    start, _, bars, beat, steady = loop_of(score)
    warp = float(np.clip(PACE * beat / 60, 1.0, 1.2)) if steady else 1.0     # a slow tune a little quicker, never hurried
    beat /= warp
    size = int(round(bars * 4 * beat * SR))
    dry, send = np.zeros((size, 2)), np.zeros((size, 2))

    def put(mono, at, pan, level, echo):
        i = int(round(at * SR)) % size
        idx = (i + np.arange(len(mono))) % size              # the end of the loop rings on into its start
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        both = np.stack([mono * l, mono * r], axis=1) * level * 1.3
        np.add.at(dry, idx, both)
        if echo:
            np.add.at(send, idx, both * echo)

    for n in limit_voices(score.notes):
        name = patch_of(n["prog"])
        put(voice(n, score, warp, rng), (n["start"] - start) / warp, n["pan"] * 0.6, .30, .12 if name in ("bass", "drum") else .5)
    for t, k, v in score.drums:
        put(drum(k), (t - start) / warp, DRUM_PAN.get(k, 0), .34 * v, .15)
    hits = groove(score, beat, bars, drive * (1.0 if steady else .8))
    for t, k, v in hits:
        put(drum(k), t, DRUM_PAN.get(k, 0), .40 * v, .1)
    low = bass_line(score, beat, bars, start, warp) if drive else []
    for t, note, v in low:
        n = dict(start=0, end=beat * .42 * warp, note=note, vel=v, ch=-1, prog=33, pan=0)
        put(voice(n, score, warp, rng), t, 0, .30 * drive, .05)

    # the echo: a short repeat that darkens as it dies, crossing over - round the loop, so it has no seam
    gap = int(min(beat / 2, .24) * SR)
    lp = butter(1, 4200, "low", fs=SR, output="sos")
    wet, tap = np.zeros_like(send), send
    for k in range(6):
        tap = np.roll(tap[:, ::-1], gap, axis=0) * .55
        tap = sosfilt(lp, np.concatenate([tap[-2000:], tap]), axis=0)[2000:]
        wet += tap
    mix = dry + wet * .8
    wrap = np.concatenate([mix[-SR:], mix, mix[:SR]])
    mix = sosfiltfilt(butter(2, 35, "high", fs=SR, output="sos"), wrap, axis=0)[SR:-SR]
    return mix, dict(bpm=60 / beat, warp=warp, steady=steady, bars=bars, seconds=size / SR, added=len(hits), bass=len(low))
