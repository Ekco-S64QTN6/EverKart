"""EverQuest's sky from the player's own sky.s3d: game/public/sky/sky.json + the layers' textures.

    python3 tools/export_sky.py

For each sky set a zone header can name (1 normal, 2 desert, 4 cottony, 5 red - the Plane of Fear;
3 is the Plane of Sky's enclosed sphere, used by no track), sky.wld holds:
    LAYER<n>1  the sky dome (opaque),
    LAYER<n>3  the cloud dome under it (drawn over the sun and moon),
    LAYER<n>2  the sky objects: the sun and the moon, each a quad on a bone turned by a four-key
               rotation track (key k at hour 6k: the sun under the world at midnight, rising at
               6, overhead at noon, setting at 18; the moon on its own circle, overhead at midnight).
The domes are written as EverQuest draws them (its own vertices, triangles and texture mapping, in
game axes: EQ (x, y, z) -> (x, z, -y)); the sun and moon as their direction at each key and their
size (the angle their quad spans)."""
import json
import struct
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from eqfiles import need  # noqa: E402
from s3d import open_image, read_archive  # noqa: E402
from wld import Wld  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SETS = (1, 2, 4, 5)


def rot(q):
    w, x, y, z = np.array(q, float) / (np.linalg.norm(q) or 1)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def game(v):
    v = np.asarray(v, float)
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], axis=-1)


def main():
    files = read_archive(need("sky.s3d"))
    wld = Wld(files["sky.wld"])
    meshes = {m["name"].replace("_DMSPRITEDEF", ""): m for m in wld.meshes(skinned=True)}
    out = ROOT / "game" / "public" / "sky"
    out.mkdir(parents=True, exist_ok=True)
    textures, sky = set(), {"sets": {}, "bodies": {}}

    def layer(name):
        m = meshes[name]
        mat = wld.material_list(m["material_list"])[0]
        textures.add(mat["texture"])
        # EQ's v runs down the bitmap: the reader flipped it; flip it back (textures load unflipped)
        uv = m["uv"] * np.array([1.0, -1.0])
        # its texture's mean colour: what the dome looks like at a distance (the fog of a zone under it)
        mean = np.asarray(open_image(files[mat["texture"]]).convert("RGB"), float).reshape(-1, 3).mean(0)
        return {"pos": np.round(game(m["verts"]), 5).ravel().tolist(), "uv": np.round(uv, 5).ravel().tolist(),
                "index": m["tris"][:, [0, 2, 1]].ravel().tolist(), "texture": mat["texture"].replace(".bmp", ""),
                "render": mat["render"], "mean": np.round(mean).astype(int).tolist()}

    for n in SETS:
        sky["sets"][n] = {"sky": layer(f"LAYER{n}1"), "clouds": layer(f"LAYER{n}3")}
    # the sun and the moon (LAYER12, shared by every set but the Plane of Sky's)
    for body, track in (("sun", "SUN_TRACKDEF"), ("moon", "MOON_TRACKDEF")):
        m = meshes[body.upper()]
        b = next(b for t, nm, b in wld.fragments if nm == track)
        frames = struct.unpack_from("<I", b, 4)[0]
        dirs = [game(rot(struct.unpack_from("<4h", b, 8 + 16 * k)) @ np.array([0, 0, 1.0])) for k in range(frames)]
        v = m["verts"]
        dist = float(np.abs(v[:, 2]).mean())
        half = float(np.abs(v[:, :2]).max())
        mats = wld.material_list(m["material_list"])
        tex = mats[int(m["tri_material"][0])]["texture"]
        textures.add(tex)
        sky["bodies"][body] = {"texture": tex.replace(".bmp", ""), "dirs": np.round(dirs, 5).tolist(),
                               "angle": round(2 * float(np.arctan(half / dist)), 5)}
    for t in sorted(textures):
        open_image(files[t]).convert("RGB").save(out / f"{t.replace('.bmp', '')}.png")
    (out / "sky.json").write_text(json.dumps(sky))
    print(f"  sky: sets {list(SETS)}, sun and moon, {len(textures)} textures")


if __name__ == "__main__":
    main()
