#!/usr/bin/env python3
"""A fingerprint of every track built here: its road and the zone it runs through, as a kart meets them
(not its people, its music or its light). Two players can race a track together when both games have the
same one (game/src/net/protocol.js).

    python3 tools/prints.py        -> game/public/prints.json   { track: fingerprint }
"""
import hashlib
import json
import struct

import numpy as np

from eqfiles import PUBLIC

SHOW = {"title", "sub", "npcs", "people", "music", "scenes", "vignettes", "life", "laps", "skins"}
KIND = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def zone_print(file):
    """The zone's triangles, to the hundredth of a unit (its textures may be packed differently elsewhere)."""
    data = file.read_bytes()
    n = struct.unpack_from("<I", data, 12)[0]
    g, at = json.loads(data[20:20 + n]), 28 + n
    h = hashlib.sha256()

    def read(i):
        a = g["accessors"][i]
        v = g["bufferViews"][a["bufferView"]]
        kind, wide = np.dtype(KIND[a["componentType"]]), {"SCALAR": 1, "VEC3": 3}[a["type"]]
        step = v.get("byteStride") or kind.itemsize * wide
        raw = np.frombuffer(data, np.uint8, step * (a["count"] - 1) + kind.itemsize * wide, at + v.get("byteOffset", 0) + a.get("byteOffset", 0))
        x = np.lib.stride_tricks.as_strided(raw, (a["count"], kind.itemsize * wide), (step, 1)).copy().view(kind)
        return np.floor(x.astype(float) * (100 if kind == np.float32 else 1) + 0.5).astype("<i8")

    for m in g["meshes"]:
        for p in m["primitives"]:
            h.update(read(p["attributes"]["POSITION"]).tobytes())
            if "indices" in p:
                h.update(read(p["indices"]).tobytes())
    return h.hexdigest()


def main():
    out, zones = {}, {}
    for f in sorted((PUBLIC / "tracks").glob("*.json")):
        d = json.loads(f.read_text())
        file = PUBLIC / "zones" / (d["zone"] if d["zone"].endswith(".glb") else f"{d['zone']}.glb")
        if not d.get("path") or not file.exists():
            continue
        zones.setdefault(file, zone_print(file)) if file not in zones else None
        road = json.dumps({k: v for k, v in d.items() if k not in SHOW}, sort_keys=True)
        out[f.stem] = hashlib.sha256((road + zones[file]).encode()).hexdigest()[:16]
    (PUBLIC / "prints.json").write_text(json.dumps(out, indent=1))
    print(f"fingerprints of {len(out)} tracks")


if __name__ == "__main__":
    main()
