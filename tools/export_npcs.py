"""Export posed EQ NPC models as glTF for the 3D game.

    python3 tools/export_npcs.py veeshan kael gfaydark

For every NPC listed under "npcs3d" in tracks/<name>.json, writes
game/public/npcs/<zone>_<MODEL>.glb: the model in its idle pose (first frame of P01),
textured, in game axes (EQ model x forward, y left, z up -> game x, y up, -z), feet
at y = 0, facing -z (the game's "forward").
"""
import contextlib
import functools
import io
import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from eqfiles import PUBLIC, eq, need  # noqa: E402
from eq_chr import Characters, _quat_matrix  # noqa: E402
from export_gltf import MASKED, Gltf, masking  # noqa: E402
from s3d import open_image, read_archive  # noqa: E402
from wld import Wld  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent


def export(zone, model, chars):
    verts, uv, tris, _ = chars.model(model)
    used, inv = np.unique(tris.ravel(), return_inverse=True)
    verts, uv, tris = verts[used], uv[used], inv.reshape(-1, 3)
    mats = chars.last_materials
    # model faces +x; turn it to face game -z: EQ (x, y, z) -> game (-y, z, -x)
    pos = np.stack([-verts[:, 1], verts[:, 2], -verts[:, 0]], axis=1).astype(np.float32)
    pos[:, 1] -= pos[:, 1].min()
    uvs = np.stack([uv[:, 0], -uv[:, 1]], axis=1).astype(np.float32)
    # smooth normals for lighting (the game lights characters; the zone has baked light)
    t = tris[:, [0, 2, 1]]
    fn = np.cross(pos[t[:, 1]] - pos[t[:, 0]], pos[t[:, 2]] - pos[t[:, 0]])
    normals = np.zeros_like(pos)
    for k in range(3):
        np.add.at(normals, t[:, k], fn)
    normals /= np.linalg.norm(normals, axis=1, keepdims=True) + 1e-9
    normals = normals.astype(np.float32)
    g = Gltf()
    prims = []
    keys = sorted({m for m in mats if m[0]}, key=str)
    for tex, mode in keys:
        sel = np.array([m == (tex, mode) for m in mats])
        data = chars.files.get(tex)
        if data is None:
            continue
        import io
        from PIL import Image
        im = open_image(data)
        tri = tris[sel][:, [0, 2, 1]]
        used, inv = np.unique(tri.ravel(), return_inverse=True)
        mat = {"name": tex, "pbrMetallicRoughness": {"baseColorTexture": {"index": g.texture(tex, im, masking(mode))},
                                                     "metallicFactor": 0.0, "roughnessFactor": 1.0},
               "doubleSided": True}
        if mode in MASKED:
            mat.update(alphaMode="MASK", alphaCutoff=0.5)
        g.j["materials"].append(mat)
        prims.append({"attributes": {"POSITION": g.accessor(pos[used], "VEC3"),
                                     "NORMAL": g.accessor(normals[used], "VEC3"),
                                     "TEXCOORD_0": g.accessor(uvs[used], "VEC2")},
                      "indices": g.accessor(inv.astype(np.uint32), "SCALAR", target=34963),
                      "material": len(g.j["materials"]) - 1})
    extras = {"height": float(pos[:, 1].max())}
    sk = getattr(chars, "last_skeleton", None)       # a driver: its hips (it sits by them) and hands (the wheel goes there)
    if sk:
        game = lambda w: [float(-w[1, 3]), float(w[2, 3] - verts[:, 2].min()), float(-w[0, 3])]
        hands = []
        for i, t in enumerate(sk["tracks"]):
            sfx = chars._frag(t)[1][len(model):]
            if sfx.startswith("PE"):
                extras["hip"] = game(sk["world"][i])
            if re.fullmatch(r"FI_[LR](_TRACK)?", sfx):
                hands.append(game(sk["world"][i]))
        if len(hands) == 2:
            extras["hands"] = [(a + b) / 2 for a, b in zip(*hands)]
    g.node(model, prims, extras=extras)
    out = PUBLIC / "npcs"
    out.mkdir(parents=True, exist_ok=True)
    g.save(out / f"{zone}_{model}.glb")
    print(f"  {zone}_{model}: {len(tris)} tris, {pos[:, 1].max():.0f} units tall, "
          f"{(out / f'{zone}_{model}.glb').stat().st_size // 1024} KB")


def main(names):
    for name in names:
        cfg = json.loads((ROOT / "tracks" / f"{name}.json").read_text())
        chars = Characters(cfg["zone"])
        for npc in cfg.get("npcs3d", []):
            export(cfg["zone"], npc["model"], chars)





# ---------------------------------------------------------------------------------------
# Skinned + animated export
FRAME_S = 0.1                    # EQ animation frames run at ~10 per second
# EQ's animation codes: P01 stand, O01 idle fidget, P02 sit down (to rest: it ends seated), P03 shuffle,
# P05 kneel (looting a corpse), L01 walk, L02 run; D05 dying (ends lying on the ground); S01 cheer,
# S02 mourn, S03 wave;
# C01 kick, C02 1h weapon, C03 2h slash, C04 2h blunt, C05 throw (a monster's claw / tail),
# C06 offhand, C07 bash, C08 hand to hand, C09 archery, C10 a monster's bite, C11 round kick;
# T04 / T05 / T06 casting (T06: a dragon's breath), T07 flying kick, T08 rapid punches, T09 big punch;
# L09 swim (fish, swordfish, sea horses)
CLIPS = ["P01", "O01", "P02", "P03", "P05", "L01", "L02", "L09", "D05", "S01", "S02", "S03", "C01", "C02", "C03", "C04", "C05", "C06", "C07", "C08", "C10", "C11",
         "T04", "T05", "T06", "T07", "T08", "T09",
         # the life beside the track: S04 rude (a fist shaken at a kart), C09 archery, T02 / T03 a bard's
         # lute and flute, D01 / D02 flinching, L08 crouching (cowering in the Plane of Fear)
         "S04", "C09", "T02", "T03", "D01", "D02", "L08"]


def find_donor(chars, code, suffixes, build):
    """A model with animations whose bone tracks match ours (EQ shares animations). Among those that
    match as well as each other: one of its own sex, then the one built most like it - a Coldain
    moves as a dwarf does, a skeleton as a man. build: how long each of its bones is, by suffix."""
    best, best_score = None, 0.0
    codes = {n[3:6] for n in chars._track_index if n[:3] in ("P01", "O01") and len(n) > 6}
    suffixes = [s for s in suffixes if "_POINT" not in s]   # (where a hand holds its weapon: not a bone of the body)
    sex = "F" if code[-1] == "F" else "M"              # (the elves' bones are the same: a man moves as the men do, a skeleton too)
    for c in sorted(codes):
        if c == code:
            continue
        hits = sum(1 for sfx in suffixes if f"P01{c}{sfx}" in chars._track_index or f"O01{c}{sfx}" in chars._track_index)
        theirs = {s: np.linalg.norm(chars.track_frames(chars._track_index[c + s])[0][1]) for s in suffixes if s in build and c + s in chars._track_index}
        a, b = np.array([build[s] for s in theirs]), np.array(list(theirs.values()))
        alike = float(a @ b / max(1e-9, np.linalg.norm(a) * np.linalg.norm(b))) if len(theirs) > 2 else 0
        score = hits / max(1, len(suffixes)) + (0.002 if c[-1] == sex else 0) + 0.001 * alike
        if score > best_score:
            best, best_score = c, score
    return (best, best_score) if best_score >= 0.7 else (None, best_score)


def sunk(tracks, parents, joints, local, floor):
    """How far each frame of a clip sinks the creature into the ground: its lowest point below `floor`
    (the feet of its rest pose), 0 where it stands on it or over it. tracks: each bone's (quat xyzw,
    translation) frames; local: the vertices in their own bone's space. A clip carries the body's own
    height, and some models' clips are drawn far below the pose they were built in - a lion to its
    chest, a snake or a crocodile deep under the ground."""
    n, out = max(len(t) for t in tracks), []
    for f in range(n):
        world = []
        for i, p in enumerate(parents):                     # (a bone's parent always comes before it)
            q, t = tracks[i][min(f, len(tracks[i]) - 1)]
            m = np.eye(4)
            m[:3, :3] = _quat_matrix(q[3], q[0], q[1], q[2])
            m[:3, 3] = t
            world.append(m if p < 0 else world[p] @ m)
        z = np.einsum("nj,nj->n", np.stack(world)[joints][:, 2, :], local)
        out.append(max(0.0, floor - float(z.min())))
    return out


def export_skinned(zone, model, chars, global_chars=None, donor=None, out_name=None, grounded=False):
    """game/public/npcs/<zone>_<model>.glb: skinned mesh + idle/walk clips. grounded: its feet on the
    ground as it stands, not as it is bound (a track's `"grounded": true`)."""
    chars.anim_source = None
    # how low its feet are as it stands (its own idle's first frame), for a creature that walks but
    # whose idle hangs above where it is bound: the Plane of Fear's dracolich floated 18 units up.
    # (Not for all: a bat's, a drake's, a spectre's idle is in the air on purpose; and one whose idle
    # dips below its bind pose is raised out of the ground clip by clip, below.)
    stand = None
    if grounded and "P01" in set(chars.anims_of(model)):
        frame, chars.frame = chars.frame, 0
        stand = float(chars.model(model, "P01", guard=False)[0][:, 2].min())
        chars.frame = frame
    verts, uv, tris, _ = chars.model(model, None, guard=False)   # rest pose, every face (skinned: see keep_faces)
    joints = chars.last_joints
    sk = chars.last_skeleton
    mats = chars.last_materials
    used, inv = np.unique(tris.ravel(), return_inverse=True)
    verts, uv, joints, tris = verts[used], uv[used], joints[used], inv.reshape(-1, 3)
    names = [chars._frag(t)[1] for t in sk["tracks"]]
    suffixes = [n[len(model):] if n.startswith(model) else n for n in names]

    # which archive / model supplies the animations: a clip the model has of its own is its
    # own; one it lacks (a wurm has only a shuffle, P03) is borrowed from a model with the same
    # bones (the dragon's), so nothing stands frozen in its bind pose
    src_chars, src_code = chars, model
    build = {s: float(np.linalg.norm(chars.track_frames(t)[0][1])) for s, t in zip(suffixes, sk["tracks"])}
    own = set(chars.anims_of(model)) & set(CLIPS)
    if donor:                                        # e.g. classic player races share sets
        src_code = donor
        own = set()
    elif not {"P01", "O01"} & own or not {"L01", "L02"} & own or not any(c[0] == "C" for c in own):   # (a skeleton fights as the people do)
        donor, score = find_donor(chars, model, suffixes, build)
        if global_chars is not None:                  # a player-race set that fits at least as well wins
            gd, gs = find_donor(global_chars, model, suffixes, build)
            if gd and (donor is None or gs >= score):
                donor, score, src_chars = gd, gs, global_chars
        if donor:
            src_code = donor
            print(f"    {model}: borrowing what it lacks from {donor} ({score:.0%} bones match); its own: {sorted(own)}")
        else:
            own = set(CLIPS)

    def frames(anim, i):
        if anim in own:                               # the model's own animation
            name = model + suffixes[i]
            ref = chars._track_index.get(anim + name) or chars._track_index.get(anim + "A" + name)
            if ref:
                saved = chars.anim_source
                chars.anim_source = None
                out = chars.track_frames(ref)
                chars.anim_source = saved
                return out
        name = src_code + suffixes[i]
        ref = src_chars._track_index.get(anim + name) or src_chars._track_index.get(anim + "A" + name)
        if not ref:
            return None
        saved = src_chars.anim_source
        src_chars.anim_source = None
        out = src_chars.track_frames(ref)
        src_chars.anim_source = saved
        if out and src_code != model:                 # borrowed: keep our own bone lengths
            donor_rest = src_chars._track_index.get(name)
            if donor_rest:
                dl = np.linalg.norm(src_chars.track_frames(donor_rest)[0][1])
                ol = np.linalg.norm(rest[i][1])
                if dl > 1e-6:
                    out = [(q, t * (ol / dl)) for q, t in out]
        return out

    rest = [chars.track_frames(t)[0] for t in sk["tracks"]]
    world = sk["world"]
    ibm = np.stack([np.linalg.inv(w).T.reshape(-1) for w in world]).astype(np.float32)   # column-major

    g = Gltf()
    # root: EQ model axes -> game axes (faces -z, y up), feet on y = 0 as it stands
    bound = float(verts[:, 2].min())
    lift = -(bound if stand is None else stand)
    if stand is not None:
        print(f"    {model}: feet on the ground as it stands ({stand - bound:+.1f} from its bind pose)")
    root_m = np.array([[0, -1, 0, 0], [0, 0, 1, lift], [-1, 0, 0, 0], [0, 0, 0, 1]], float)
    g.j["nodes"].append({"name": model, "matrix": root_m.T.reshape(-1).tolist(), "children": [],
                         "extras": {"height": float(verts[:, 2].max() - verts[:, 2].min())}})
    g.j["scenes"][0]["nodes"].append(0)
    bone_node = []
    for i, (q, t) in enumerate(rest):
        bone_node.append(len(g.j["nodes"]))
        g.j["nodes"].append({"name": names[i], "rotation": q.tolist(), "translation": t.tolist()})
    for i, p in enumerate(sk["parents"]):
        parent = g.j["nodes"][0] if p < 0 else g.j["nodes"][bone_node[p]]
        parent.setdefault("children", []).append(bone_node[i])
    skin = {"joints": bone_node, "skeleton": bone_node[0],
            "inverseBindMatrices": g.accessor(ibm.reshape(-1, 16), "MAT4", target=None)}
    g.j["skins"] = [skin]

    t = tris[:, [0, 2, 1]]
    fn = np.cross(verts[t[:, 1]] - verts[t[:, 0]], verts[t[:, 2]] - verts[t[:, 0]])
    normals = np.zeros_like(verts)
    for k in range(3):
        np.add.at(normals, t[:, k], fn)
    normals /= np.linalg.norm(normals, axis=1, keepdims=True) + 1e-9
    pos = verts.astype(np.float32)
    uvs = np.stack([uv[:, 0], -uv[:, 1]], axis=1).astype(np.float32)
    j4 = np.zeros((len(pos), 4), np.uint16)
    j4[:, 0] = joints
    w4 = np.zeros((len(pos), 4), np.float32)
    w4[:, 0] = 1
    prims = []
    import io
    from PIL import Image
    for tex, mode in sorted({m for m in mats if m[0]}, key=str):
        sel = np.array([m == (tex, mode) for m in mats])
        data = chars.files.get(tex)
        if data is None or not sel.any():
            continue
        im = open_image(data)
        tri = t[sel]
        used, inv = np.unique(tri.ravel(), return_inverse=True)
        mat = {"name": tex, "doubleSided": True, "pbrMetallicRoughness": {
            "baseColorTexture": {"index": g.texture(tex, im, masking(mode))}, "metallicFactor": 0.0, "roughnessFactor": 1.0}}
        if mode in MASKED:
            mat.update(alphaMode="MASK", alphaCutoff=0.5)
        g.j["materials"].append(mat)
        prims.append({"attributes": {
            "POSITION": g.accessor(pos[used], "VEC3"), "NORMAL": g.accessor(normals[used].astype(np.float32), "VEC3"),
            "TEXCOORD_0": g.accessor(uvs[used], "VEC2"), "JOINTS_0": g.accessor(j4[used], "VEC4"),
            "WEIGHTS_0": g.accessor(w4[used], "VEC4")},
            "indices": g.accessor(inv.astype(np.uint32), "SCALAR", target=34963),
            "material": len(g.j["materials"]) - 1})
    g.j["meshes"].append({"name": model, "primitives": prims})
    g.j["nodes"].append({"name": model + "_mesh", "mesh": 0, "skin": 0})
    g.j["nodes"][0]["children"].append(len(g.j["nodes"]) - 1)

    anims, raised = [], {}
    local = np.einsum("nij,nj->ni", np.stack([np.linalg.inv(w) for w in world])[joints], np.c_[verts, np.ones(len(verts))])
    root = sk["parents"].index(-1)
    for clip in CLIPS:
        channels, samplers = [], []
        posed = [frames(clip, i) for i in range(len(names))]
        found = sum(1 for fr in posed if fr)
        if found < len(names) * 0.5:
            continue
        # on the ground, not in it: the whole clip raised by as much as it sinks (a creature that dies
        # sinks as it falls: frame by frame). Swimming, there is no ground
        deep = sunk([fr or [r] for fr, r in zip(posed, rest)], sk["parents"], joints, local, -lift)
        if clip[0] != "D":
            deep = [float(np.median(deep))] * len(deep)
        if clip != "L09" and max(deep) > 0.01 * (verts[:, 2].max() + lift):
            fr = posed[root] or [rest[root]]
            posed[root] = [(fr[min(k, len(fr) - 1)][0], fr[min(k, len(fr) - 1)][1] + np.array([0, 0, d])) for k, d in enumerate(deep)]
            raised[clip] = round(float(max(deep) / (verts[:, 2].max() + lift)), 2)
        for i, fr in enumerate(posed):
            if not fr:
                continue
            qs = np.array([f[0] for f in fr], np.float32)
            for k in range(1, len(qs)):                     # keep quaternions on one hemisphere
                if np.dot(qs[k], qs[k - 1]) < 0:
                    qs[k] = -qs[k]
            ts = np.array([f[1] for f in fr], np.float32)
            times = (np.arange(len(fr)) * FRAME_S).astype(np.float32)
            inp = g.accessor(times, "SCALAR", target=None)
            for path, arr, kind in (("rotation", qs, "VEC4"), ("translation", ts, "VEC3")):
                samplers.append({"input": inp, "output": g.accessor(arr, kind, target=None), "interpolation": "LINEAR"})
                channels.append({"sampler": len(samplers) - 1, "target": {"node": bone_node[i], "path": path}})
        anims.append({"name": clip, "channels": channels, "samplers": samplers})
    if anims:
        g.j["animations"] = anims
    out = PUBLIC / "npcs"
    out.mkdir(parents=True, exist_ok=True)
    g.save(out / f"{out_name or zone + '_' + model}.glb")
    print(f"  {out_name or zone + '_' + model}: {len(tris)} tris, {len(names)} bones, clips {[a['name'] for a in anims]}"
          + (f", raised out of the ground (of its height): {raised}" if max(raised.values(), default=0) > 0.1 else ""))


# EQ's held items (gequip.s3d) for the people beside the track: swords, staves, shields, a miner's
# pick, a bard's lute (the rest of gequip is containers, siege engines, food) - game/src/loadout.js
# hands them out from the same list
WARDROBE = json.loads((ROOT / "game" / "src" / "wardrobe.json").read_text())
ITEMS = sorted({i for hand in ("one", "two") for kind in WARDROBE[hand].values() for i in kind}
               | set(WARDROBE["shield"]) | set(WARDROBE["bow"]) | set(WARDROBE["tool"].values()))


def export_items(names=ITEMS):
    """game/public/items/<IT>.glb: each item mesh in its own (EQ) space, as EverQuest attaches
    it to a character's R_POINT / L_POINT / SHIELD_POINT bone."""
    from export_gltf import Gltf, MASKED, TRANSLUCENT, masking
    files = read_archive(need("gequip.s3d"))
    wld = Wld(files["gequip.wld"])
    meshes = {m["name"].replace("_DMSPRITEDEF", ""): m for m in wld.meshes()}
    out = PUBLIC / "items"
    out.mkdir(parents=True, exist_ok=True)
    for name in names:
        m = meshes.get(name)
        if m is None or not len(m["tris"]):
            print(f"  item {name}: not in gequip.s3d")
            continue
        mats = wld.material_list(m["material_list"])
        g = Gltf()
        prims = []
        pos, uv = m["verts"].astype(np.float32), np.stack([m["uv"][:, 0], -m["uv"][:, 1]], axis=1).astype(np.float32)
        for mi in np.unique(m["tri_material"]):
            mat = mats[mi] if mi < len(mats) else None
            if not mat or not mat["visible"] or not mat["texture"] or mat["texture"] not in files:
                continue
            mode = mat["render"] & 0xFF
            tri = m["tris"][m["tri_material"] == mi][:, [0, 2, 1]]
            used, inv = np.unique(tri.ravel(), return_inverse=True)
            mm = {"name": mat["name"], "doubleSided": True, "pbrMetallicRoughness": {
                "baseColorTexture": {"index": g.texture(mat["texture"], open_image(files[mat["texture"]]), masking(mode))},
                "metallicFactor": 0.0, "roughnessFactor": 1.0}}
            if mode in MASKED:
                mm.update(alphaMode="MASK", alphaCutoff=0.5)
            g.j["materials"].append(mm)
            prims.append({"attributes": {"POSITION": g.accessor(pos[used], "VEC3"), "TEXCOORD_0": g.accessor(uv[used], "VEC2")},
                          "indices": g.accessor(inv.astype(np.uint32), "SCALAR", target=34963), "material": len(g.j["materials"]) - 1})
        if not prims:
            continue
        g.node(name, prims)
        g.save(out / f"{name}.glb")
    for old in out.iterdir():                         # (an item no one carries any more)
        if old.stem not in names:
            old.unlink()
    print(f"  items: {len(names)} held items exported")


def life_who(v):
    """Everyone a `life` entry names: its own `who` / `with` and each role's `who`."""
    return v.get("who", []) + v.get("with", []) + [w for r in v.get("roles", []) for w in r.get("who", [])]


def props_of(cfg):
    """The zone objects a track's life uses as props (`life[].props[].model`): "NAME" from the track's
    own zone, "zone:NAME" from another zone's objects (a forge from Butcherblock in Kaladim's camp)."""
    out = []
    for v in cfg.get("life", []):
        for p in v.get("props", []):
            src, _, name = p["model"].rpartition(":")
            out.append((src or cfg["zone"], name))
    return list(dict.fromkeys(out))


def export_props(props):
    """game/public/props/<zone>_<NAME>.glb: one of a zone's placed objects (a campfire, an anvil, a
    wagon) on its own, in game axes, its origin where EverQuest places it; animated textures (a
    campfire's flames) keep their frames, as the zone's do."""
    from export_gltf import TRANSLUCENT, axes, load_textures
    out = PUBLIC / "props"
    out.mkdir(parents=True, exist_ok=True)
    by_zone = {}
    for zone, name in props:
        by_zone.setdefault(zone, []).append(name)
    for zone, names in by_zone.items():
        archives = [read_archive(p) for p in (eq(f"{zone}_obj.s3d"), eq(f"{zone}_2_obj.s3d")) if p.exists()]
        meshes, wlds = {}, {}
        for files in archives:
            wld = Wld(files[next(k for k in files if k.endswith(".wld"))])
            for m in wld.meshes():
                meshes.setdefault(m["name"].replace("_DMSPRITEDEF", ""), (m, wld))
        textures = load_textures(archives)
        for name in names:
            if name not in meshes:
                print(f"  prop {zone}:{name}: not among {zone}'s objects")
                continue
            m, wld = meshes[name]
            mats = wld.material_list(m["material_list"])
            g = Gltf()
            pos = axes(m["verts"]).astype(np.float32)
            uv = np.stack([m["uv"][:, 0], -m["uv"][:, 1]], axis=1).astype(np.float32)
            prims = []
            for mi in np.unique(m["tri_material"]):
                mat = mats[mi] if mi < len(mats) else None
                if not mat or not mat["visible"] or mat["texture"] not in textures:
                    continue
                mode = mat["render"] & 0xFF
                tri = m["tris"][m["tri_material"] == mi][:, [0, 2, 1]]
                used, inv = np.unique(tri.ravel(), return_inverse=True)
                mm = {"name": mat["name"], "doubleSided": True, "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": g.texture(mat["texture"], textures[mat["texture"]], masking(mode))},
                    "metallicFactor": 0.0, "roughnessFactor": 1.0}, "extras": {"eqRender": mat["render"]}}
                frames = [f for f in (mat.get("frames") or []) if f in textures]
                if len(frames) > 1:
                    mm["extras"]["eqFrames"] = [g.texture(f, textures[f], masking(mode)) for f in frames]
                    mm["extras"]["eqSleep"] = mat.get("sleep") or 150
                if mode in MASKED:
                    mm.update(alphaMode="MASK", alphaCutoff=0.5)
                elif mode in TRANSLUCENT:
                    mm.update(alphaMode="BLEND")
                g.j["materials"].append(mm)
                prims.append({"attributes": {"POSITION": g.accessor(pos[used], "VEC3"), "TEXCOORD_0": g.accessor(uv[used], "VEC2")},
                              "indices": g.accessor(inv.astype(np.uint32), "SCALAR", target=34963), "material": len(g.j["materials"]) - 1})
            if prims:
                g.node(name, prims)
                g.save(out / f"{zone}_{name}.glb")
    print(f"  props: {sum(len(n) for n in by_zone.values())} zone objects exported")


def people_of(cfg):
    """The player characters a track names (its `people`, its scenes' heroes and crews, its life), as
    pc_<race>_a<armor>: 0 cloth, 1 leather, 2 chain, 3 plate, 4 a monk's robes, 10-16 a caster's
    robes - a dark elf in leather is pc_DAM_a1. (file, model, armor) each."""
    named = list(cfg.get("people", []))
    for v in cfg.get("life", []):                     # the zone's life: who does what
        named += [w for w in life_who(v) if w.startswith("pc_")]
    for v in cfg.get("vignettes", []):
        for k in ("heroes", "crew"):
            named += v.get(k, [])
        named += [v["hero"]] if isinstance(v.get("hero"), str) else []
    out = []
    for f in dict.fromkeys(n for n in named if n.startswith("pc_")):
        m = re.fullmatch(r"pc_([A-Z]{3})_a(\d+)", f)
        if not m:
            raise SystemExit(f"{cfg['name']}: {f} is not pc_<race>_a<armor>")
        # Also supply the alternatives the scene dresser may pick. Keep monks in
        # their own body and never substitute a metal torso for a robe.
        armor = int(m[2])
        sets = WARDROBE["armor"]
        options = sets["robe"] if armor >= 10 else [] if armor == 4 else sets["town"] + sets["raid"]
        for a in [armor, *options]:
            out.append((f"pc_{m[1]}_a{a}", m[1], a))
    return list(dict.fromkeys(out))


@functools.lru_cache(maxsize=3)
def characters(file):
    """A zone's characters (its name), or one of the archives every zone shares (its file name)."""
    return Characters(archive=need(file)) if file.endswith(".s3d") else Characters(file)


@functools.lru_cache(maxsize=None)
def home_of(model, zone):
    """Where a creature's model is: the zone's own, else those every zone shares - the skeletons,
    elementals and the like in global_chr.s3d, the gods and their kind in global2_chr.s3d."""
    for file in (zone, "global_chr.s3d", "global2_chr.s3d"):
        if model in characters(file).names():
            return file
    raise SystemExit(f"{model}: neither {zone}'s characters nor the shared ones (global_chr.s3d, global2_chr.s3d) have it")


def creatures_of(cfg):
    """The creatures a track's scenes use: [(file, model, where its model is, texture set, grounded)]."""
    zone = cfg["zone"]
    models = [n["model"] for n in cfg.get("npcs3d", [])] + [s["model"] for s in cfg.get("scenes", [])]
    for v in cfg.get("life", []):
        models += [m for m in life_who(v) if not m.startswith("pc_")]
    for v in cfg.get("vignettes", []):                # the zone's scenes in the race intro
        models += [m for m in v.get("foes", []) + v.get("heroes", []) + v.get("models", []) + v.get("chase", []) + ([v["model"]] if v.get("model") else [])
                   + [v[k] for k in ("foe", "hero") if isinstance(v.get(k), str)] if not m.startswith("pc_")]
    # a creature the zone has no model for, borrowed from another zone's (Greater Faydark's black
    # bears from Nektulos: `"from": "nektulos"`); still exported as <zone>_<model>
    away = {spec["model"]: spec["from"] for spec in cfg.get("npcs3d", []) if spec.get("from")}
    # NPCs shown in several texture sets (one dragon of each colour, a named dragon's own
    # colours): <zone>_<model>_v<n>
    looks = [(spec["model"], v) for spec in cfg.get("npcs3d", []) for v in spec.get("variants", [])]
    looks += [(sc["model"], sc["variant"]) for sc in cfg.get("scenes", []) if "variant" in sc]
    looks += [(v["foe"], v["foeVariant"]) for v in cfg.get("vignettes", []) if "foeVariant" in v]
    looks += [(m.split(".")[0], int(m.split(".")[1])) for m in models if "." in m]
    out = [(f"{zone}_{m}_v{v}", m, v) for m, v in looks]
    # the skin its creatures wear here (`"skins": {"GOB": 2}`: Everfrost's goblins are the blue ones)
    skins = cfg.get("skins", {})
    out += [(f"{zone}_{m}", m, skins.get(m)) for m in dict.fromkeys(m.split(".")[0] for m in models)]
    grounded = {spec["model"] for spec in cfg.get("npcs3d", []) if spec.get("grounded")}
    return [(file, m, away.get(m, zone), v, m in grounded) for file, m, v in dict.fromkeys(out)]


def make(job):
    """One model's file: a person (pc_...) or a creature. What it printed, and what went wrong."""
    from export_drivers import ANIM_FROM
    kind, file, model, *rest = job
    said = io.StringIO()
    try:
        with contextlib.redirect_stdout(said):
            people = characters("global_chr.s3d")
            if kind == "person":
                people.armor, people.variant = rest[0], None
                export_skinned("pc", model, people, donor=ANIM_FROM[model], out_name=file)
                people.armor = None
            else:
                zone, variant, grounded = rest
                chars = characters(home_of(model, zone))
                chars.variant = variant
                export_skinned(zone, model, chars, people, out_name=file, grounded=grounded)
                chars.variant = None
        return said.getvalue(), None
    except (Exception, SystemExit) as e:
        return said.getvalue(), f"{file}: {type(e).__name__}: {e}"


def main_skinned(names):
    export_items()
    tracks = [json.loads((ROOT / "tracks" / f"{name}.json").read_text()) for name in names]
    export_props([p for cfg in tracks for p in props_of(cfg)])
    heroes = people_of({"name": "wardrobe.json", "people": WARDROBE["visitors"]})      # (they come to every race)
    for cfg in tracks:                                # each zone's own adventurers (Neriak's dark elves ...)
        heroes += [h for h in people_of(cfg) if h not in heroes]
    jobs = [("person", *h) for h in heroes] + [("creature", *c) for cfg in tracks for c in creatures_of(cfg)]
    wrong = []
    with ProcessPoolExecutor(max(1, min(8, (os.cpu_count() or 2) * 2 // 3))) as pool:
        for said, error in pool.map(make, jobs):      # (in order: one zone's models stay together, and its archive in memory)
            print(said, end="", flush=True)
            if error:
                wrong.append(error)
    if wrong:
        raise SystemExit("these models were not exported:\n  " + "\n  ".join(wrong))
    # in no scene any more, worn by nobody any more
    made = {j[1] for j in jobs}
    worn = {f for f, _, _ in heroes} | {f for t in (ROOT / "tracks").glob("*.json") for f, _, _ in people_of({"name": t.stem, **json.loads(t.read_text())})}
    for old in (PUBLIC / "npcs").glob("*.glb"):
        if old.stem not in worn if old.stem.startswith("pc_") else any(old.stem.startswith(cfg["zone"] + "_") for cfg in tracks) and old.stem not in made:
            old.unlink()


if __name__ == "__main__":
    main_skinned(sys.argv[1:])
