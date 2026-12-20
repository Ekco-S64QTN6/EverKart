#!/usr/bin/env python3
"""The zones' music as EverQuest scored it: the zone's .xmi, General MIDI, through FluidSynth and a
soundfont. (The game's other soundtrack, DJ NeoBitz's remixes, ships with the game: game/src/soundtrack/.)

    python3 tools/export_music.py               # every tune the tracks use
    python3 tools/export_music.py kael oasis    # these tracks' tunes

game/public/music/
    <tune>.ogg          the tune, looped without a seam: cut on the bar where it keeps one, what still
                        rings at the end carried over into the start; every tune equally loud
    music.json          the tunes there are, and their lengths

FluidSynth: the one on the PATH, the Setup's own (fluidsynth/), or FLUIDSYNTH=<its program>. The soundfont:
SOUNDFONT=<file>, else the first of SOUNDFONTS found, else the Setup's own. Without either the tracks play DJ NeoBitz's remix, or nothing.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import midi_loop  # noqa: E402
import xmi2mid  # noqa: E402
import audio  # noqa: E402
from eqfiles import PUBLIC, TRACKS, eq  # noqa: E402

OUT = PUBLIC / "music"
LOUDNESS = -16.0            # LUFS: every tune
CEILING = 0.89              # -1 dB
# where a General MIDI soundfont usually is (the first one found plays the music as EverQuest scored it)
SOUNDFONTS = ["/usr/share/soundfonts/FluidR3_GM.sf2", "/usr/share/sounds/sf2/FluidR3_GM.sf2",
              "/usr/share/soundfonts/default.sf2", "/usr/share/sounds/sf2/default-GM.sf2",
              "/usr/share/soundfonts/GeneralUser-GS.sf2", "/usr/share/sounds/sf2/TimGM6mb.sf2",
              "/usr/share/soundfonts/FluidR3_GS.sf2"]


OWN = ROOT / "fluidsynth"   # the Windows Setup's own: fluidsynth.exe and a soundfont (tools/windows/)


def fluidsynth():
    own = OWN / "fluidsynth.exe"
    return os.environ.get("FLUIDSYNTH") or (str(own) if own.is_file() else shutil.which("fluidsynth"))


def soundfont():
    """The soundfont to play with, when the computer has FluidSynth and one."""
    found = [p for p in [os.environ.get("SOUNDFONT"), *SOUNDFONTS, *map(str, sorted(OWN.glob("*.sf[23]")))] if p and Path(p).is_file()]
    return found[0] if found and fluidsynth() else None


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
        subprocess.run([fluidsynth(), "-ni", "-q", "-g", "0.5", "-r", str(rate), "-T", "raw", "-O", "float",
                        "-F", str(raw), sf, str(mid)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        x = np.fromfile(raw, np.float32).reshape(-1, 2).astype(float)
    loop = midi_loop.loop_of(midi_loop.Score(midi))
    size, start = int(round(loop.seconds * rate)), int(round(loop.start * rate))
    out = np.zeros((size, 2))
    np.add.at(out, (np.arange(len(x)) - start) % size, x)
    return out, rate


def level(x, rate):
    """The same loudness for every tune; the few peaks above the ceiling are rounded off."""
    y = x
    for _ in range(3):
        y = y * 10 ** ((LOUDNESS - audio.loudness(y, rate)) / 20)
        knee = CEILING * 0.7
        a = np.abs(y)
        y = np.where(a > knee, np.sign(y) * (knee + (CEILING - knee) * np.tanh((a - knee) / (CEILING - knee))), y)
    return y, audio.loudness(y, rate)


def make(job):
    tune, zone, sf = job
    x, rate = through_soundfont(midi_of(tune, zone), sf)
    x, loud = level(x, rate)
    audio.write(OUT / f"{tune}.ogg", x, rate)
    return tune, {"seconds": round(len(x) / rate, 2), "lufs": round(loud, 1)}


def main(tracks):
    wanted = tunes(tracks or TRACKS)
    sf = soundfont()
    OUT.mkdir(parents=True, exist_ok=True)
    index = OUT / "music.json"
    done = json.loads(index.read_text()) if index.exists() else {}
    have = [(t, z, sf) for t, z in sorted(wanted.items()) if eq(f"{z}.xmi").exists()] if sf else []
    if not sf:
        print("no FluidSynth or no General MIDI soundfont here: EverQuest's own music is left out "
              "(docs/INSTALL.md, Music)")
    for t in sorted(set(wanted) - {h[0] for h in have}):
        if sf:
            print(f"{t}: no {wanted[t]}.xmi in your EverQuest files - that track has no music of EverQuest's")
    with ProcessPoolExecutor(max(1, min(6, (os.cpu_count() or 2) // 2))) as pool:
        for tune, facts in pool.map(make, have):
            done[tune] = facts
            print(f"{tune:18s} {facts['seconds']:.0f} s, {facts['lufs']} LUFS")
    if not tracks:                                    # everything made afresh: nothing left over from before
        done = {t: done[t] for t, _, _ in have}
        keep = {f"{t}.ogg" for t in done}
        for p in OUT.glob("*.ogg"):
            if p.name not in keep:
                p.unlink()
    index.write_text(json.dumps(done, indent=1) + "\n")


if __name__ == "__main__":
    main(sys.argv[1:])
