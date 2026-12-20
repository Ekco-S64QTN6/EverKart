"""Sound files for the game: read EverQuest's wavs, measure how loud a tune is, write Ogg Vorbis."""
import io

import numpy as np


def read(data):
    """A sound file's bytes -> (samples, one column per channel; rate)."""
    import soundfile
    return soundfile.read(io.BytesIO(data), always_2d=True, dtype="float32")


def write(path, x, rate, quality=0.4):
    """Ogg Vorbis; quality 0 .. 1."""
    import soundfile
    x = np.asarray(x, np.float32)
    with soundfile.SoundFile(path, "w", rate, x.shape[1], format="OGG", subtype="VORBIS", compression_level=1 - quality) as f:
        for i in range(0, len(x), 1 << 15):          # (a long tune in one piece is more than libsndfile's encoder takes)
            f.write(x[i:i + (1 << 15)])


def loudness(x, rate):
    """Integrated loudness in LUFS (ITU-R BS.1770-4): weighted as ears weigh it, its silences left out."""
    from scipy.signal import bilinear, lfilter
    y = np.asarray(x, float)
    # the standard's two filters (a head's shelf, then a high-pass), for this sample rate
    w = 2 * np.pi * 1681.974450955533
    g, q = 10 ** (3.999843853973347 / 20), 0.7071752369554196
    b, a = bilinear([g, g ** 0.4996667741545416 * w / q, w * w], [1, w / q, w * w], rate)
    y = lfilter(b, a, y, axis=0)
    w, q = 2 * np.pi * 38.13547087602444, 0.5003270373238773
    b, a = bilinear([1, 0, 0], [1, w / q, w * w], rate)
    y = lfilter(b, a, y, axis=0)
    block, step = int(round(0.4 * rate)), int(round(0.1 * rate))
    total = np.concatenate([np.zeros((1, y.shape[1])), np.cumsum(y * y, axis=0)])
    starts = np.arange(0, max(1, len(y) - block + 1), step)
    power = ((total[np.minimum(starts + block, len(y))] - total[starts]) / block).sum(axis=1)
    lufs = lambda p: -0.691 + 10 * np.log10(max(p, 1e-12))
    loud = power[power > 10 ** ((-70 + 0.691) / 10)]
    if not len(loud):
        return -70.0
    loud = loud[loud > loud.mean() / 10]             # (the relative gate: 10 LU under the mean)
    return float(lufs(loud.mean()))
