#!/usr/bin/env python3
"""The zones' music: EverQuest's own tunes (the zone's .xmi), played two ways.

    python3 tools/export_music.py               # every tune the tracks use
    python3 tools/export_music.py kael oasis    # these tracks' tunes

game/public/music/
    <tune>.ogg          as EverQuest scored it: General MIDI, through FluidSynth and a soundfont
                        (left out when the computer has neither)
    <tune>_16bit.ogg    the same notes on a 16-bit console's sound chip, with a rhythm section for
                        the race (retro_synth.py: every sound is made there, nothing is sampled)
    music.json          the tunes there are, and their lengths

Both loop without a seam - cut on the bar where the tune keeps one, what still rings at the end
carried over into the start - and all of them play equally loud.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import retro_synth  # noqa: E402
import xmi2mid  # noqa: E402
from build import TRACKS, soundfont, tool  # noqa: E402
from eqfiles import eq  # noqa: E402

OUT = ROOT / "game" / "public" / "music"
LOUDNESS = -16.0            # LUFS: every tune, both ways
CEILING = 0.89              # -1 dB


def tunes(tracks):
    """{tune: its zone} for these tracks (a zone with no music of its own borrows a neighbour's)."""
    out = {}
    for t in tracks:
        cfg = json.loads((ROOT / "tracks" / f"{t}.json").read_text())
        if cfg.get("music3d"):
            out[Path(cfg["music3d"]).stem] = cfg.get("music_zone", cfg["zone"])
    return out


def midi_of(tune, zone):
    """The tune as standard MIDI: <zone>_<n> is the n-th sequence of the zone's .xmi."""
    seqs = list(xmi2mid.sequences(eq(f"{zone}.xmi").read_bytes()))
    return xmi2mid.convert(seqs[int(tune.rsplit("_", 1)[1])])[0]


def through_soundfont(midi, sf):
    """The tune on FluidSynth, as a loop: (samples, rate)."""
    rate = 44100
    with tempfile.TemporaryDirectory() as d:
        mid, raw = Path(d) / "t.mid", Path(d) / "t.raw"
        mid.write_bytes(midi)
        subprocess.run([tool("fluidsynth"), "-ni", "-q", "-g", "0.5", "-r", str(rate), "-T", "raw", "-O", "float",
                        "-F", str(raw), sf, str(mid)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        x = np.fromfile(raw, np.float32).reshape(-1, 2).astype(float)
    loop = retro_synth.loop_of(retro_synth.Score(midi))
    size, start = int(round(loop.seconds * rate)), int(round(loop.start * rate))
    out = np.zeros((size, 2))
    np.add.at(out, (np.arange(len(x)) - start) % size, x)
    return out, rate


def level(x, rate):
    """The same loudness for every tune; the few peaks above the ceiling are rounded off."""
    def lufs(y):
        # (the loop's own loudness: measured on a file, as players measure it)
        r = subprocess.run([tool("ffmpeg"), "-hide_banner", "-nostats", "-f", "f32le", "-ar", str(rate), "-ac", "2", "-i", "-",
                            "-af", "ebur128", "-f", "null", "-"], input=y.astype(np.float32).tobytes(), capture_output=True)
        return float(re.findall(rb"I:\s+(-?[\d.]+) LUFS", r.stderr)[-1])
    y = x
    for _ in range(3):
        y = y * 10 ** ((LOUDNESS - lufs(y)) / 20)
        knee = CEILING * 0.7
        a = np.abs(y)
        y = np.where(a > knee, np.sign(y) * (knee + (CEILING - knee) * np.tanh((a - knee) / (CEILING - knee))), y)
    return y, lufs(y)


def save(x, rate, path):
    subprocess.run([tool("ffmpeg"), "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(rate), "-ac", "2", "-i", "-",
                    "-map_metadata", "-1", "-c:a", "libvorbis", "-q:a", "4", str(path)], input=x.astype(np.float32).tobytes(), check=True)


def make(job):
    tune, zone, sf = job
    midi = midi_of(tune, zone)
    facts = {}
    if sf:
        x, rate = through_soundfont(midi, sf)
        x, loud = level(x, rate)
        save(x, rate, OUT / f"{tune}.ogg")
        facts["eq"] = {"seconds": round(len(x) / rate, 2), "lufs": round(loud, 1)}
    x, f = retro_synth.arrange(midi)
    x, loud = level(x, retro_synth.SR)
    save(x, retro_synth.SR, OUT / f"{tune}_16bit.ogg")
    facts["16bit"] = {"seconds": round(len(x) / retro_synth.SR, 2), "lufs": round(loud, 1), "bpm": round(f["bpm"])}
    return tune, facts


def main(tracks):
    wanted = tunes(tracks or TRACKS)
    sf = soundfont() if tool("fluidsynth") else None
    OUT.mkdir(parents=True, exist_ok=True)
    index = OUT / "music.json"
    done = json.loads(index.read_text()) if index.exists() else {}
    have = [(t, z, sf) for t, z in sorted(wanted.items()) if eq(f"{z}.xmi").exists()]
    for t in sorted(set(wanted) - {h[0] for h in have}):
        print(f"{t}: no {wanted[t]}.xmi in your EverQuest files - that track has no music")
    with ProcessPoolExecutor(max(1, min(6, (os.cpu_count() or 2) // 2))) as pool:
        for tune, facts in pool.map(make, have):
            done[tune] = facts
            print(f"{tune:18s}", "  ".join(f"{k}: {v['seconds']:.0f} s, {v['lufs']} LUFS" + (f", {v['bpm']} bpm" if "bpm" in v else "") for k, v in facts.items()))
    if not tracks:                                    # everything made afresh: nothing left over from before
        done = {t: done[t] for t, _, _ in have}
        keep = {f"{t}{e}" for t in done for e in (".ogg", "_16bit.ogg")}
        for p in OUT.glob("*.ogg"):
            if p.name not in keep:
                p.unlink()
    index.write_text(json.dumps(done, indent=1) + "\n")


if __name__ == "__main__":
    main(sys.argv[1:])
