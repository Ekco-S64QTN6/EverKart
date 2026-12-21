"""Stereo edit of the two in-game race mixes and locally extracted sound effects."""
import os
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly, butter, sosfilt

sys.path.insert(0, "tools")
import audio

PUBLIC = Path("game/public")
RATE = 48000
COUNT = 3170 * RATE // 60
T = np.arange(COUNT) / RATE
mix = np.zeros((COUNT, 2))


def read(name):
    wave, sr = sf.read(PUBLIC / (name + ".ogg"), always_2d=True)
    return resample_poly(wave, RATE, sr)


def score(name, start, level):
    wave = read("music/race_" + name)
    i = round(start * RATE)
    end = min(i + len(wave), COUNT)
    mix[i:end] += wave[:end-i] * np.interp(T[i:end], *zip(*level))[:, None]


def effect(name, start, gain, speed=1, pan=0, offset=0, length=12, fade=.08, attack=.007):
    wave = read("sfx/" + name).mean(axis=1)
    n = int(min((len(wave) - offset * RATE) / speed, length * RATE))
    t = np.arange(n) / RATE
    w = np.interp((t * speed + offset) * RATE, np.arange(len(wave)), wave)
    w *= gain * np.minimum(1, np.minimum(t / attack, (n / RATE - t) / fade))
    p = np.linspace(*pan, n) if isinstance(pan, tuple) else pan
    x = w[:, None] * np.array([np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)]).T
    i = round(start * RATE)
    mix[i:i+n] += x[:len(mix)-i]


def downbeat(at, gain):
    t = np.arange(RATE) / RATE
    sine = np.sin(2 * np.pi * (39 * t + 3.5 * (1 - np.exp(-t * 29))))
    i = round(at * RATE)
    mix[i:i+RATE] += gain * (sine * np.exp(-t * 5.8) * np.minimum(t * 320, 1))[:, None]


# Temple of Veeshan at 120 BPM. Change to Sky's 144 BPM cue as the pack climbs away.
score("templeveeshan_3", 0, [(0, 0), (.18, 1), (2.38, 1), (2.53, .64), (5.15, .66), (5.46, .32),
                           (5.59, 1.04), (21.48, 1.02), (21.68, .62), (23.38, .65), (24, 1.04),
                           (31.39, 1), (31.91, .38), (32.13, 0)])
score("felwithea_2", 32, [(32, 0), (32.015, 1.04), (44, 1.05), (47.75, 1.1), (47.98, .78),
                          (50.7, .8), (52.77, 0)])
effect("whirl", 0, .45, 1.05, (-.35, .35), length=2.65, fade=.6)
for i in range(3):
    effect("tick", 2.5 + i, 1.32, 1 + .06 * i)
effect("go", 5.49, .43)
for at in [.17, 2.5, 5.5, 7.5, 12, 16.5, 21.5, 24, 26, 29.25, 32, 37+5/6, 45+1/3, 47+5/6]:
    downbeat(at, .24)
for at, duration, speed, gain, pan in [
    (2.32, 3.27, .74, .31, -.1), (5.35, 3.4, 1.18, .5, .22), (7.58, 2.51, 1.04, .34, .31),
    (9.95, 2.29, 1.23, .34, -.2), (14.23, 2.5, 1.2, .34, .19), (16.45, 5.18, 1.15, .34, -.16),
    (23.84, 2.31, 1.15, .37, .05), (26, 3.5, 1.28, .38, -.18), (29.1, 4.2, 1.12, .39, .19),
    (37.74, 5.6, 1.2, .36, -.12), (42, 1.79, 1.3, .32, .2), (45.28, 2.8, 1.31, .49, -.18)]:
    effect("kart", at, gain, speed, pan, length=duration, fade=.42, attack=.12)
for i, at in enumerate([2.47, 4, 5.5, 7.5, 10, 12, 14.5, 19.25, 24, 29.25, 32, 35+1/3, 40+1/3, 43+2/3, 47.67]):
    speed = [1.28, 1.7, 1.19][i % 3]
    effect("whoosh", at - .48 / speed, .23, speed, (-.82, .82) if i % 2 else (.82, -.82),
           offset=1.69, length=1.85 / speed, fade=.52, attack=.25)
effect("wolf", 11, .62)
effect("gate", 12.19, .24, 1.22, (-.24, .4), length=2.23, fade=.41)
effect("cast", 16.52, .21, 1.26)
effect("ice", 17.4, 1.14)
effect("fire", 20.08, .27, 1.14)
effect("fire", 22.12, .47, .79, (-.37, .44))
effect("thunder", 22.37, .32, .81)
effect("thunder", 24.84, .41, 1.21)
effect("fire", 26.85, .34, 1.2)
effect("travel", 29.08, .23, 1.1, (-.9, .95))
effect("whirl", 31.5, .48, .97, (.35, -.45), length=6.1, attack=.52, fade=.6)
effect("wolf", 38.58, .64)
effect("invis", 41.92, .38, .89)
effect("travel", 43.58, .25, 1.12)
effect("ding", 47.68, .38, .91)
mix = sosfilt(butter(2, 30, fs=RATE, btype="highpass", output="sos"), mix, axis=0)
for _ in range(3):
    mix *= 10 ** ((-14.6 - audio.loudness(mix, RATE)) / 20)
    a = np.abs(mix)
    mix = np.sign(mix) * np.where(a < .61, a, .61 + .217 * np.tanh((a - .61) / .217))
sf.write(Path(os.environ.get("PLATES", "work/trailer2")) / "master.wav", mix, RATE, subtype="PCM_24")
print(round(audio.loudness(mix, RATE), 2), "LUFS, peak", np.max(abs(mix)))
