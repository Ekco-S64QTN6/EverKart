#!/usr/bin/env python3
"""The game's soundtrack: DJ NeoBitz's remixes of EverQuest's music, cut out of his mixes, each made into
a loop that plays for as long as a race lasts, all equally loud.

    python3 tools/soundtrack.py <folder with his mixes, as downloaded>

game/src/soundtrack/<name>.ogg, and index.js: which track plays which, where each loops. These ship with
the game (they are not built from anybody's EverQuest files). A track with no remix of its own plays
EverQuest's own tune (tools/export_music.py).

A loop: the two moments of the song most alike, over SPAN seconds each way, at least half the song apart
(the end of the loop jumps back to its start); the jump is lined up on the drums to a few milliseconds,
then on the waveform to the sample, and crossfaded over a quarter of a second. The song plays its intro once, then the loop.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.signal import stft

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import audio  # noqa: E402

OUT = ROOT / "game" / "src" / "soundtrack"
LOUDNESS = -16.0                                      # LUFS, as EverQuest's own tunes (export_music.py)
LIGHT = ("The Light of Norrath", "https://www.youtube.com/watch?v=iaAuky-Th24")
REVISITED = ("EverQuest Revisited", "https://www.youtube.com/watch?v=MfxnnMa2whw")
KELETHIN = ("Kelethin (Greater Faydark) Cyber Remix", None)
# name: (the mix, where the song is in it (seconds, by the mix's own chapters), its title, the tracks)
SONGS = {
    "menu_music01": (KELETHIN, (0, None), "Kelethin (Greater Faydark) Cyber Remix", ["menu"]),
    "freeport": (LIGHT, (288, 379), "Freeport", ["ecommons"]),
    "sea": (LIGHT, (579, 689), "Sea Theme", ["erudsxing"]),
    "rivervale": (LIGHT, (689, 789), "Rivervale", ["mischiefplane"]),
    "felwithe": (LIGHT, (975, 1127), "Felwithe", ["growthplane"]),
    "karana": (LIGHT, (1497, 1651), "The Plains of Karana", ["northkarana"]),
    "kelethin": (REVISITED, (867, 1090), "Kelethin v2", ["gfaydark"]),
}
MIXES = {LIGHT: "The Light of Norrath", REVISITED: "EverQuest Revisited", KELETHIN: "Kelethin (Greater Faydark) Cyber Remix"}

HOP = 2048                                            # samples a frame
EDGE = 5.0                                            # seconds kept clear of the next song (the mixes crossfade)
SPAN = 4.0                                            # seconds on each side of a jump that must sound alike
FADE = 0.25                                           # seconds of crossfade at the jump


def frames(x, rate, hop=HOP, n=4096):
    """Each frame's loudness in 40 bands, and its 12 pitch classes, as one direction (unit length)."""
    f, _, z = stft(x.mean(axis=1), rate, nperseg=n, noverlap=n - hop, boundary=None, padded=False)
    p = np.abs(z) ** 2
    edges = np.geomspace(60, 12000, 41)
    mel = np.log(np.stack([p[(f >= a) & (f < b)].sum(axis=0) for a, b in zip(edges[:-1], edges[1:])]) + 1e-9)
    keep = (f > 60) & (f < 5000)
    pc = np.round(12 * np.log2(f[keep] / 440)).astype(int) % 12
    chroma = np.stack([p[keep][pc == k].sum(axis=0) for k in range(12)])
    chroma = chroma / (chroma.sum(axis=0, keepdims=True) + 1e-12) * 12
    v = np.concatenate([mel - mel.mean(axis=1, keepdims=True), chroma - 1]).T
    return (v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-9)).astype(np.float32), mel


def hits(x, rate, hop=128, n=2048):
    """How sharply the sound starts, every `hop` samples, over 24 bands (the drums, the plucks)."""
    f, _, z = stft(x.mean(axis=1), rate, nperseg=n, noverlap=n - hop, boundary=None, padded=False)
    p = np.abs(z) ** 2
    edges = np.geomspace(50, 16000, 25)
    band = np.stack([p[(f >= a) & (f < b)].sum(axis=0) for a, b in zip(edges[:-1], edges[1:]) if ((f >= a) & (f < b)).any()])
    e = np.log(band + band.mean(axis=1, keepdims=True) * 0.01 + 1e-12)
    o = np.maximum(np.diff(e, axis=1, prepend=e[:, :1]), 0).sum(axis=0)
    k = int(0.4 * rate / hop)
    return np.maximum(o - np.convolve(o, np.ones(k) / k, "same"), 0)


def together(x, rate, start, end, side=3.0):
    """How well the drums after the jump keep to what would have followed (-1..1: their hits, correlated)."""
    k = int(side * rate)
    a, b = hits(x[start:start + k], rate), hits(x[end:end + k], rate)
    a, b = a - a.mean(), b - b.mean()
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))


def candidates(v, rate, quiet, least=0.25, most=6):
    """The likeliest jumps: (likeness, start frame, end frame), the best first, each a different one."""
    n, w = len(v), int(SPAN * rate / HOP)
    sim, out = v @ v.T, []
    for lag in range(int(least * n), n - 2 * w - int(2 * rate / HOP)):
        run = np.convolve(np.diagonal(sim, lag), np.ones(2 * w) / (2 * w), "valid")   # run[k]: start frames k .. k+2w
        start = np.arange(len(run)) + w
        ok = (start >= w + int(2 * rate / HOP)) & ~quiet[np.minimum(start + lag, n - 1)]
        if ok.any():
            k = int(np.argmax(np.where(ok, run, -9)))
            out.append((float(run[k]), int(start[k]), int(start[k] + lag)))
    out.sort(reverse=True)
    picked = []
    for c in out:
        if all(abs(c[2] - c[1] - (p[2] - p[1])) > 2 * rate / HOP or abs(c[1] - p[1]) > 2 * rate / HOP for p in picked):
            picked.append(c)
        if len(picked) == most:
            break
    return picked


def line_up(x, rate, start, end):
    """The end moved to where the song runs on most like it does from the start: by the hits around the
    jump to 3 ms (within a quarter second), then by the waveform to the sample."""
    hop, span, reach = 128, int(2.0 * rate / 128), int(0.25 * rate / 128)
    hs = hits(x[start - span * hop:start + span * hop], rate)
    he = hits(x[end - (span + reach) * hop:end + (span + reach) * hop], rate)
    m = len(hs)
    c = [np.dot(hs, he[k:k + m]) / (np.linalg.norm(he[k:k + m]) * np.linalg.norm(hs) + 1e-9) for k in range(len(he) - m + 1)]
    end += (int(np.argmax(c)) - reach) * hop
    mono, n = x.mean(axis=1), int(0.05 * rate)
    ref = mono[start:start + n]
    shifts = np.arange(-hop, hop + 1)
    c = [np.dot(ref, mono[end + d:end + d + n]) / (np.linalg.norm(mono[end + d:end + d + n]) * np.linalg.norm(ref) + 1e-9) for d in shifts]
    return end + int(shifts[int(np.argmax(c))])


def find_loop(x, rate, a, b):
    """Where to loop the song x[a:b] (samples): (start, end) of the loop in samples, how alike the two sides
    of the jump sound (0..1: their frames over SPAN each way), how well the drums keep to it (together()).
    Of the likeliest jumps: the most alike, the longest, the drums best kept."""
    v, mel = frames(x[a:b], rate)
    loud = mel.max(axis=0)
    quiet = loud < np.median(loud) - 2.0                            # (a break, or the fade-out: no jump there)
    tried = []
    for alike, s, e in candidates(v, rate, quiet):
        start = a + s * HOP
        end = line_up(x, rate, start, a + e * HOP)
        drums = together(x, rate, start, end)
        tried.append((alike + 0.4 * (e - s) / len(v) + 0.3 * max(drums, 0), start, end, alike, drums))
    _, start, end, alike, drums = max(tried)
    return start, end, alike, drums


def cut(x, rate, a, b, name):
    """The song from its mix: (samples, loop start, loop end in seconds, facts)."""
    start, end, alike, drums = find_loop(x, rate, a, b)
    n = int(FADE * rate)
    q = np.linspace(0, np.pi / 2, n)[:, None]                       # (equal power: the two sides are alike, not the same)
    y = x[a:end].copy()
    y[-n:] = x[end - n:end] * np.cos(q) + x[start - n:start] * np.sin(q)   # the last moment before the jump becomes the one before the start
    if a:                                                           # (out of a mix: it fades in over the last song's tail)
        k = int(0.4 * rate)
        y[:k] *= np.linspace(0, 1, k)[:, None]
    y = y * 10 ** ((LOUDNESS - audio.loudness(y[start - a:], rate)) / 20)
    peak = float(np.abs(y).max())
    if peak > 0.97:
        y *= 0.97 / peak
    return y, (start - a) / rate, (end - a) / rate, {"alike": round(alike, 3), "drums": round(drums, 2), "peak": round(peak, 2)}


def source(folder, mix):
    """The mix's file in the folder: the one whose name has its title in it."""
    found = [p for p in Path(folder).iterdir() if p.suffix.lower() in (".mp3", ".ogg", ".opus", ".wav", ".flac") and MIXES[mix] in p.name]
    if not found:
        raise SystemExit(f"no file with \"{MIXES[mix]}\" in its name in {folder}")
    return found[0]


def main(folder):
    OUT.mkdir(parents=True, exist_ok=True)
    read, table = {}, {}
    for name, (mix, (a, b), title, tracks) in SONGS.items():
        if mix not in read:
            read[mix] = audio.read(source(folder, mix).read_bytes())
        x, rate = read[mix]
        lo, hi = int(a * rate) + (int(EDGE * rate) if a else 0), int((b - EDGE) * rate) if b else len(x)
        y, s, e, facts = cut(x, rate, lo, hi, name)
        audio.write(OUT / f"{name}.ogg", y, rate, quality=0.5)
        table[name] = {"title": title, "mix": MIXES[mix], "video": mix[1], "start": round(s, 6), "end": round(e, 6), "tracks": tracks}
        print(f"{name:13s} {title:40s} {len(y) / rate:5.0f} s, loops {s:5.1f}-{e:5.1f} s, "
              f"the jump: {facts['alike']:.2f} alike, the drums {facts['drums']:.2f} together")
    lines = ["// DJ NeoBitz's remixes of EverQuest's music: which track plays which, and where each loops (seconds).",
             "// Written by tools/soundtrack.py. Credit: DJ NeoBitz (original music: Jay Barbeau and the EverQuest sound team).",
             "// (each file named in full: the game's build packs only what it can see named)", "", "export const SONGS = {"]
    for name, t in table.items():
        lines.append(f"  {name}: {{ url: new URL('./{name}.ogg', import.meta.url).href, title: {json.dumps(t['title'])}, mix: {json.dumps(t['mix'])}, "
                     f"start: {t['start']}, end: {t['end']}, tracks: {json.dumps(t['tracks'])} }},")
    lines += ["};", "", "// the track's remix, if DJ NeoBitz made one of its tune", "export const remixOf = (track) => Object.values(SONGS).find((s) => s.tracks.includes(track)) ?? null;", ""]
    (OUT / "index.js").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
