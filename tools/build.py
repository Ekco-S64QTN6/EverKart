#!/usr/bin/env python3
"""Build EverKart from your EverQuest files.

    python3 tools/build.py            # everything: pull what the game needs out of Everquest/,
                                      # then build the desktop app for this system (game/release/)
    python3 tools/build.py --data     # the game's data only, no desktop app
    python3 tools/build.py kael       # one track only, with everything it says (development)

Every step remembers what it was made from (its code, its track file, your EverQuest files) and is
only done again when one of them changed: after an update a build takes as long as what is new.

Needs: Python 3.10+ with tools/requirements.txt; for the desktop app Node.js 18+ (npm). For the zones'
music as EverQuest scored it: FluidSynth and a General MIDI soundfont (SOUNDFONT=/path/to/soundfont.sf2 if
it is not found); without them those tracks play DJ NeoBitz's remixes where there are some, else nothing.

The Windows installer runs this too, with a Python of its own (tools/windows/):
    build.py --eq <EverQuest folder> --out <folder> --setup   its progress, a line at a time:
        @<0..1000> <what is being made>,   ! <what went wrong>
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"
sys.path.insert(0, str(TOOLS))
AGAIN = 1                                             # one more makes every step run again everywhere


def arguments():
    a = argparse.ArgumentParser(description="Build EverKart from your EverQuest files.")
    a.add_argument("tracks", nargs="*", help="only these tracks (development)")
    a.add_argument("--eq", help="the EverQuest folder (default: Everquest/, or EVERQUEST_DIR)")
    a.add_argument("--out", help="where the game's data goes (default: game/public/ and work/)")
    a.add_argument("--data", action="store_true", help="the game's data only, no desktop app")
    a.add_argument("--setup", action="store_true", help="tell an installer how far it is")
    a.add_argument("--all", action="store_true", help="do every step again")
    return a.parse_args()


class Step:
    """One piece of the game's data: the commands that make it, and what they make it from."""

    def __init__(self, name, say, run, made, cost, config=(), extra="", after=(), slots=1):
        self.name, self.say, self.run, self.made, self.cost = name, say, run, made, cost
        self.config, self.extra, self.after, self.slots = config, extra, after, slots


def plan(tracks):
    """Every step of the whole game's data, the longest first."""
    from eqfiles import PUBLIC, WORK
    import export_music
    out = []
    for t in tracks:
        file = ROOT / "tracks" / f"{t}.json"
        cfg = json.loads(file.read_text(encoding="utf-8"))
        zone = cfg["zone"]
        out.append(Step(f"track {t}", cfg.get("title", t),
                        [["extract_zone.py", zone], ["export_gltf.py", zone, "--plan"], ["export_track.py", t],
                         ["export_gltf.py", zone]],       # (last: trees and props come off the routed road)
                        [PUBLIC / "tracks" / f"{t}.json", PUBLIC / "zones" / f"{zone}.glb", WORK / "zones" / zone / "mesh.npz"],
                        COST.get(t, 30), [file, ROOT / "tracks" / "zone_headers.json"]))
    out.sort(key=lambda s: -s.cost)
    configs = [ROOT / "tracks" / f"{t}.json" for t in tracks]
    every = [s.name for s in out]
    return out + [
        Step("spells", "Spell effects", [["export_fx.py"], ["export_spellfx.py"], ["export_icons.py"]],
             [PUBLIC / "fx" / "fx.json", PUBLIC / "spellfx" / "spells.json", PUBLIC / "icons" / "wolf.png"], COST["spells"]),
        Step("sounds", "Sound effects", [["export_sfx.py"]], [PUBLIC / "sfx" / "kart.ogg"], COST["sounds"]),
        Step("sky", "The sky, the sun and the moons", [["export_sky.py"]], [PUBLIC / "sky" / "sky.json"], COST["sky"]),
        Step("people", "Creatures and people beside the road", [["export_npcs.py", *tracks]],
             [PUBLIC / "npcs", PUBLIC / "items", PUBLIC / "props"], COST["people"], [*configs, ROOT / "game" / "src" / "wardrobe.json"],
             after=every, slots=99),
        Step("racers", "The racers and their karts", [["export_drivers.py"]], [PUBLIC / "drivers" / "index.json", PUBLIC / "kart" / "wood.jpg"],
             COST["racers"], after=[*every, "people"]),
        Step("music", "The music", [["export_music.py"]], [PUBLIC / "music" / "music.json"], COST["music"], configs,
             extra=str(export_music.soundfont()), after=[*every, "people"], slots=99),
    ]


# about how long each takes, in seconds (one full build on one computer, 2026-12-20): what the progress
# bar goes by. A track not listed counts 30.
COST = {"people": 16, "racers": 19, "music": 22, "spells": 1, "sounds": 1, "sky": 1,
        "butcher": 62, "growthplane": 58, "ecommons": 47, "everfrost": 42, "northkarana": 40, "gfaydark": 38,
        "vpeak": 35, "oasis": 35, "fearplane": 34, "mischiefplane": 31, "nektulos": 31, "lavastorm": 30,
        "erudsxing": 30, "hateplane": 21, "veeshan": 17, "kael": 13, "unrest": 8}


def code_of(script, seen=None):
    """A tool and every tool it imports."""
    seen = set() if seen is None else seen
    if script not in seen:
        seen.add(script)
        for m in re.findall(r"^\s*(?:from|import) (\w+)", (TOOLS / script).read_text(encoding="utf-8"), re.M):
            if (TOOLS / f"{m}.py").exists():
                code_of(f"{m}.py", seen)
    return seen


def digest(step):
    """What a step is made from, but for EverQuest's files."""
    h = hashlib.sha256(f"{AGAIN} {step.run} {step.extra}".encode())
    for f in [TOOLS / c for c in sorted(set().union(*(code_of(r[0]) for r in step.run)))] + sorted(step.config):
        h.update(f.name.encode() + f.read_bytes().replace(b"\r\n", b"\n"))
    return h.hexdigest()[:24]


class Build:
    def __init__(self, steps, again, setup):
        from eqfiles import DATA, EQ, PUBLIC, WORK
        self.steps, self.setup, self.eq, self.public, self.work = steps, setup, EQ, PUBLIC, WORK
        self.state_file, self.logs = WORK / "steps.json", WORK / "log"
        self.logs.mkdir(parents=True, exist_ok=True)
        PUBLIC.mkdir(parents=True, exist_ok=True)
        try:
            self.state = {} if again else json.loads(self.state_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.state = {}
        self.keys = {s.name: digest(s) for s in steps}
        self.lock, self.procs, self.stop = threading.Lock(), set(), False
        self.env = {**os.environ, "EVERQUEST_DIR": str(EQ), "PYTHONUTF8": "1", "PYTHONUNBUFFERED": "1",
                    # one thread each for the maths: the steps themselves run side by side
                    "OMP_NUM_THREADS": "1", "OPENBLAS_NUM_THREADS": "1", "MKL_NUM_THREADS": "1"}
        if DATA:
            self.env["EVERKART_DATA"] = str(DATA)

    def stamp(self, name):
        p = self.eq.joinpath(*name.split("/"))
        if not p.exists():
            return None
        return [0, 0] if p.is_dir() else [p.stat().st_size, int(p.stat().st_mtime)]

    def fresh(self, step):
        was = self.state.get(step.name)
        return bool(was and was["key"] == self.keys[step.name] and all(m.exists() for m in step.made)
                    and all(self.stamp(f) == v for f, v in was["reads"].items()))

    def make(self, step):
        reads = self.logs / f"{step.name}.reads"
        reads.unlink(missing_ok=True)
        t0 = time.time()
        with open(self.logs / f"{step.name}.txt", "w", encoding="utf-8", errors="replace") as log:
            for cmd in step.run:
                if self.stop:
                    return None
                log.write(f"+ {' '.join(cmd)}\n")
                log.flush()
                p = subprocess.Popen([sys.executable, str(TOOLS / cmd[0]), *cmd[1:]], cwd=ROOT, stdout=log, stderr=subprocess.STDOUT,
                                     stdin=subprocess.DEVNULL, env={**self.env, "EVERKART_READS": str(reads)})
                with self.lock:
                    self.procs.add(p)
                code = p.wait()
                with self.lock:
                    self.procs.discard(p)
                if code:
                    raise RuntimeError(step.name)
        lines = reads.read_text(encoding="utf-8").split("\n") if reads.exists() else []
        must = sorted({x.split("\t")[1] for x in lines if x.startswith("must")})
        with self.lock:
            self.state[step.name] = {"key": self.keys[step.name], "seconds": round(time.time() - t0, 1), "must": must,
                                     "reads": {f: self.stamp(f) for f in sorted({x.split("\t")[1] for x in lines if x})}}
            self.save()
        reads.unlink(missing_ok=True)
        return step

    def save(self):
        new = self.state_file.with_suffix(".new")
        new.write_text(json.dumps(self.state, indent=1), encoding="utf-8")
        new.replace(self.state_file)

    def tell(self, done, total, what):
        if self.setup:
            print(f"@{round(1000 * done / max(total, 1))} {what}", flush=True)
        else:
            print(f"[{100 * done / max(total, 1):3.0f}%] {what}", flush=True)

    def run(self):
        todo = [s for s in self.steps if not self.fresh(s)]
        names = {s.name for s in todo}
        # what goes by the tracks is made again when one of them is
        todo += [s for s in self.steps if s.name not in names and s.name in ("people",) and names & set(s.after)]
        names = {s.name for s in todo}
        ready = self.public / "built.json"
        if todo:
            ready.unlink(missing_ok=True)             # (an unfinished build is never taken for a whole one)
        total, done = sum(s.cost for s in todo), 0
        slots = free = workers()
        running, started, going = {}, {}, None
        with ThreadPoolExecutor(slots) as pool:
            waiting = list(todo)
            while waiting or running:
                for s in list(waiting):
                    size = min(s.slots, slots)
                    if size <= free and not any(a in names for a in s.after if a in {w.name for w in waiting} | {r.name for r in running.values()}):
                        free -= size
                        waiting.remove(s)
                        running[pool.submit(self.make, s)] = s
                        started[s.name] = time.time()
                going = next(iter(running.values()))
                # between two steps the bar moves by the clock
                part = sum(min(0.95, (time.time() - started[s.name]) / (s.cost * self.pace(slots))) * s.cost for s in running.values())
                self.tell(done + part, total, going.say)
                over, _ = wait(running, timeout=1 if self.setup else 15, return_when=FIRST_COMPLETED)
                for f in over:
                    s = running.pop(f)
                    free += min(s.slots, slots)
                    if f.exception():
                        self.fail(s, f.exception())
                    done += s.cost
        if todo or not ready.exists():
            import prints
            prints.main()
            ready.write_text(json.dumps({"steps": self.keys}, indent=1), encoding="utf-8")
        return todo

    def pace(self, slots):
        return 1.3 if slots > 4 else 2

    def fail(self, step, error):
        self.stop = True
        with self.lock:
            for p in self.procs:
                p.kill()
        log = self.logs / f"{step.name}.txt"
        said = [x for x in log.read_text(encoding="utf-8", errors="replace").split("\n") if x.strip()] if log.exists() else []
        if self.setup:
            print(f"! {step.say}: {said[-1] if said else error}", flush=True)
            print(f"! The whole story: {log}", flush=True)
            os._exit(1)
        print("\n".join(said[-25:]))
        print(f"\nEverKart could not be built: {step.say} went wrong (above; all of it in {log})", flush=True)
        os._exit(1)


def workers():
    """How many tracks to build side by side: by processors and by memory (a track takes up to 2 GB)."""
    try:
        if os.name == "nt":
            import ctypes

            class Memory(ctypes.Structure):
                _fields_ = [("size", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(n, ctypes.c_ulonglong) for n in
                            ("total", "free", "total_page", "free_page", "total_virtual", "free_virtual", "free_extended")]
            m = Memory(size=ctypes.sizeof(Memory))
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
            memory = m.free
        else:
            memory = int(re.search(r"MemAvailable:\s+(\d+)", Path("/proc/meminfo").read_text()).group(1)) * 1024
    except Exception:
        memory = 4 << 30
    return max(1, min((os.cpu_count() or 2) * 2 // 3, int(memory / (2 << 30)), 8))


def preflight(app):
    """Stop early, with what to do, when something the build needs is missing."""
    missing = []
    for mod, pkg in (("numpy", "numpy"), ("PIL", "Pillow"), ("scipy", "scipy"), ("matplotlib", "matplotlib"), ("soundfile", "soundfile")):
        try:
            __import__(mod)
        except ImportError:
            missing.append(f"Python package {pkg}  (pip install -r tools/requirements.txt)")
    if app and not shutil.which("npm"):
        missing.append("Node.js 18 or newer, with npm  (builds the desktop app)")
    if missing:
        raise SystemExit("EverKart cannot be built yet - missing:\n  " + "\n  ".join(missing)
                         + "\nThe installer (install.sh) sets these up: see docs/INSTALL.md")


def needs(state):
    """tools/needs.txt: the EverQuest files a build cannot do without (the Windows installer looks for them)."""
    files = sorted({f for s in state.values() for f in s["must"]}, key=str.lower)
    (TOOLS / "needs.txt").write_text("\n".join(files) + "\n", encoding="utf-8")


def main():
    a = arguments()
    if a.eq:
        os.environ["EVERQUEST_DIR"] = a.eq
    if a.out:
        os.environ["EVERKART_DATA"] = str(Path(a.out).resolve())
    venv = ROOT / ".venv" / "bin" / "python"           # (the packages the installer put there)
    if venv.exists() and Path(sys.prefix) != ROOT / ".venv":
        os.execv(venv, [str(venv), __file__, *sys.argv[1:]])
    from eqfiles import EQ, TRACKS, need
    try:
        need("global_chr.s3d")                        # stops with what to do if there is no EverQuest there
    except SystemExit as e:
        raise SystemExit("! " + str(e).replace("\n", " ") if a.setup else e)
    preflight(app=not (a.tracks or a.data or a.out))
    if a.tracks:                                      # development: one after the other, with all they say
        for s in plan(TRACKS):
            if s.name in {f"track {t}" for t in a.tracks}:
                for cmd in s.run:
                    print("+", " ".join(cmd))
                    subprocess.run([sys.executable, str(TOOLS / cmd[0]), *cmd[1:]], check=True, cwd=ROOT)
        for cmd in (["export_npcs.py", *a.tracks], ["export_music.py", *a.tracks], ["prints.py"]):
            subprocess.run([sys.executable, str(TOOLS / cmd[0]), *cmd[1:]], check=True, cwd=ROOT)
        print("\ndone - cd game && npm run dev")
        return
    if not a.setup:
        print(f"EverQuest files: {EQ}")
    t0 = time.time()
    b = Build(plan(TRACKS), a.all, a.setup)
    made = b.run()
    if a.setup:
        print("@1000 Done", flush=True)
        return
    print(f"the game's data: {len(made)} of {len(b.steps)} parts made in {time.time() - t0:.0f} s" if made else "the game's data: nothing new")
    if not a.out:
        needs(b.state)
    if not (a.data or a.out):
        game, npm = ROOT / "game", shutil.which("npm")
        subprocess.run([npm, "install"], check=True, cwd=game)
        subprocess.run([npm, "run", "dist"], check=True, cwd=game)
        app = sorted((game / "release").glob("EverKart-*.AppImage"), key=lambda p: p.stat().st_mtime)
        print(f"\ndone - play: {app[-1] if app else game / 'release'}")


if __name__ == "__main__":
    main()
