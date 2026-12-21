"""Run from the project root after film.mjs, trailer/art.mjs and trailer/mix.py.
Pass zero-based cut numbers to re-render individual shots. Run without to assemble.
"""
from pathlib import Path
import os
import subprocess as sp
import sys

os.chdir(os.environ.get("PLATES", "work/trailer2"))
# End frames on the two music grids, 30 frames/beat and 25 frames/beat.
# Source name, timeline end, trim in frames, overlays in seconds within the take.
CUTS = [
    ("ascent", 150, 10, [("title", .12, 2.48)]),
    ("grid", 240, 16, [("tick3", 0, .98), ("tick2", 1, 1.5)]),
    ("eyes", 330, 29, [("tick2", 0, .48), ("tick1", .5, 1.49)]),
    ("launch", 450, 12, []),
    ("cover", 600, 21, [("riders", .04, 2.42)]),
    ("woods", 720, 0, []),
    ("spires", 870, 0, [("zone", .04, 2.44)]),
    ("shore", 990, 29, []),
    ("snow", 1155, 6, [("magic", .06, 2.62)]),
    ("fire", 1290, 10, []),
    ("dragon", 1440, 6, []),
    ("dungeon", 1560, 10, []),
    ("split", 1755, 8, [("split", .08, 3.18)]),
    ("pack", 1920, 31, [("online", .1, 2.7)]),
    ("soar", 2120, 9, [("sky", .14, 3.25)]),
    ("spire", 2270, 12, []),
    ("climb", 2420, 14, []),
    ("flight", 2520, 40, []),
    ("hive", 2620, 24, []),
    ("eye", 2720, 51, []),
    ("finish", 2870, 144, []),
    ("finale", 3170, 0, [("end", .12, 5)]),
]


def run(*args):
    sp.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", *args], check=True)


def cut(i):
    name, end, trim, layers = CUTS[i]
    frames = end - (CUTS[i - 1][1] if i else 0)
    args = ["-ss", str(trim / 60), "-i", name + ".mp4"]
    grade = "eq=gamma=1.11:contrast=1.05:saturation=1.1"
    if name == "split":
        grade += ",drawbox=958:0:4:ih:0x111524:t=fill,drawbox=0:538:iw:4:0x111524:t=fill"
    graph = ["[0:v]setpts=PTS-STARTPTS," + grade + "[bg0]"]
    for n, (art, a, b) in enumerate(layers):
        args += ["-loop", "1", "-framerate", "60", "-i", art + ".png"]
        tick = art.startswith("tick")
        duration = .05 if tick else .18
        y = "0" if tick else f"26*pow(1-clip((t-{a})/.34,0,1),3)"
        effects = ["format=rgba"]
        if not tick or a:
            effects.append(f"fade=in:st={a}:d={.42 if art == 'end' else duration}:alpha=1")
        if art != "end" and not (tick and b == frames / 60):
            effects.append(f"fade=out:st={b-duration}:d={duration}:alpha=1")
        graph += [f"[{n+1}:v]" + ",".join(effects) + f"[art{n}]",
                  f"[bg{n}][art{n}]overlay=y='{y}':format=auto[bg{n+1}]"]
    last = "format=yuv420p"
    if not i:
        last += ",fade=in:st=0:d=0.18"
    if name == "finale":
        last += ",fade=out:st=4.52:d=0.48"
    graph.append(f"[bg{len(layers)}]" + last + "[out]")
    run(*args, "-filter_complex_threads", "4", "-filter_complex", ";".join(graph), "-map", "[out]",
        "-frames:v", str(frames), "-c:v", "libx264", "-threads", "7", "-preset", "fast", "-crf", "16",
        "-g", "120", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-pix_fmt", "yuv420p", f"cut{i:02}.mp4")
    print(i, name, frames, flush=True)


def assemble():
    for i, (name, end, *_) in enumerate(CUTS):
        length = int(sp.check_output(["ffprobe", "-loglevel", "error", "-show_entries", "stream=nb_frames",
                                      "-of", "csv=p=0", f"cut{i:02}.mp4"]))
        if length != end - (CUTS[i - 1][1] if i else 0):
            raise ValueError(f"{name} has {length} frames")
    run("-i", "poster.jpg", "-i", "thumb.png", "-filter_complex",
        "[0:v]eq=gamma=1.31:contrast=1.09:saturation=1.24[bg];[bg][1:v]overlay=0:0:format=auto[out]",
        "-map", "[out]", "-frames:v", "1", "-q:v", "2", "EverKart-Thumbnail.jpg")
    Path("join.txt").write_text("".join(f"file 'cut{i:02}.mp4'\n" for i in range(len(CUTS))))
    run("-f", "concat", "-safe", "0", "-i", "join.txt", "-i", "master.wav", "-map", "0:v", "-map", "1:a",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-movflags", "+faststart",
        "-metadata", "title=EverKart | Race Norrath | Plane of Sky", "EverKart-Race-Norrath.mp4")


if __name__ == "__main__":
    for i in range(len(CUTS)):
        if not sys.argv[1:] or str(i) in sys.argv[1:]:
            cut(i)
    if not sys.argv[1:] or "assemble" in sys.argv:
        assemble()
