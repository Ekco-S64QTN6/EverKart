"""Race arrangements for the zone scores. Render a separate rhythm section so a crowded
MIDI file can use all sixteen channels, and so the melody stays out in front of the mix.
Times in the source are seconds. The rhythm part is written in sixteenths.
"""
import struct

from xmi2mid import write_vlq

# Target tempo, bass and answering instrument (GM, zero based), groove.
PARTS = {
    "kaladima_6": (132, 32, 45, "march"),
    "freporte_0": (126, 34, 25, "ride"),
    "erudsxing_0": (140, 33, 114, "coast"),
    "halas_5": (122, 43, 46, "march"),
    "eerie_8": (138, 38, 47, "storm"),
    "gfaydark_4": (118, 32, 12, "coast"),
    "felwithea_0": (120, 42, 46, "ride"),
    "felwithea_2": (144, 35, 46, "ride"),
    "neriakc_12": (118, 38, 30, "storm"),
    "kael_3": (152, 34, 47, "march"),
    "lavastorm_0": (148, 38, 29, "storm"),
    "rivervale_0": (128, 32, 105, "coast"),
    "nektulos_0": (124, 39, 10, "night"),
    "northkarana_1": (132, 33, 25, "ride"),
    "nro_0": (132, 32, 104, "coast"),
    "eerie_2": (126, 43, 6, "night"),
    "templeveeshan_1": (116, 34, 48, "march"),
    "templeveeshan_3": (120, 38, 30, "storm"),
}
# Kick, snare, accents from the answering voice, percussion.
GROOVES = {
    "march": ((0, 6, 8, 11), (4, 12, 15), (0, 3, 6, 10, 14), 41),
    "ride": ((0, 4, 8, 12), (4, 12), (2, 6, 9, 11, 14), 51),
    "coast": ((0, 3, 8, 10), (4, 12), (2, 5, 7, 10, 13), 70),
    "storm": ((0, 3, 6, 8, 10, 14), (4, 12), (0, 2, 6, 8, 11, 14), 46),
    "night": ((0, 6, 10, 13), (8,), (1, 4, 7, 11, 14), 54),
}


def arrangement(tune, score, loop):
    """A new MIDI stem, and the tempo ratio to apply to both parts before synthesis."""
    bpm, bass, answer, style = PARTS[tune]
    kicks, snares, accents, colour = GROOVES[style]
    beat = 60 / bpm
    events = [(0, bytes([0xc0, bass])), (0, bytes([0xc1, answer])), (0, bytes([0xb1, 10, 85]))]

    def play(ch, step, pitch, velocity, duration=0.5):
        start = round(step * beat * 30)
        stop = round((step + duration) * beat * 30)
        events.extend([(start, bytes([0x90 + ch, pitch, velocity])), (stop, bytes([0x80 + ch, pitch, 0]))])

    # Follow the bass and upper chord tones that actually sound in each half bar. In the
    # sparse ambient zones leave rests when the strings fall silent.
    for bar in range(loop.bars):
        start = bar * 16
        section = (bar // 4) % 4
        break_bar = section == 2 and bar % 4 < 2
        fill = bar % 8 == 7 or bar == loop.bars - 1
        for step in ((0, 8) if break_bar else kicks):
            play(9, start + step, 36, 110 if step % 4 == 0 else 88)
        for step in snares:
            play(9, start + step, 37 if break_bar else 38, 93 if step % 4 == 0 else 49)
        if not break_bar:
            for step in range(0, 16, 2):
                play(9, start + step, colour if step % 4 and section == 3 else 42, 51 if step % 4 else 35)
        if fill:
            for k, pitch in enumerate([50, 47, 45, 41]):
                play(9, start + 12 + k, pitch, 64 + k * 9)
        elif bar % 8 == 0:
            play(9, start, 49, 74, 3)
        for half in (0, 8):
            t = loop.start + (start + half) * loop.beat / 4
            inside = [n for n in score.notes if n["start"] < t + loop.beat and n["end"] > t + 0.06]
            if not inside:
                continue
            root = min(n["note"] for n in inside)
            low = 32 + (root - 32) % 12
            tones = sorted({(n["note"] - root) % 12 for n in inside})
            if not break_bar:
                play(0, start + half, low, 91, 2.7)
                play(0, start + half + 3, low + (12 if section == 3 else 0), 69, 1.6)
                play(0, start + half + 6, low, 80, 1.5)
            # A reply every other bar, opening out into a full ostinato after the break.
            if bar % 2 or section >= 2:
                for i, step in enumerate(accents):
                    if half <= step < half + 8:
                        tone = tones[(i + bar // 2) % len(tones)]
                        play(1, start + step, low + 24 + tone, 68 if step % 2 == 0 else 55, 1.4)

    track, last = bytearray(), 0
    for tick, ev in sorted(events, key=lambda e: e[0]):
        track += write_vlq(tick - last) + ev
        last = tick
    track += b"\x00\xff\x2f\x00"
    midi = b"MThd" + struct.pack(">IHHH", 6, 0, 1, 60) + b"MTrk" + struct.pack(">I", len(track)) + track
    return midi, beat / loop.beat
