#!/usr/bin/env python3
"""The spells' icons, from EverQuest's own spell gems (uifiles/default_old/spells0*.tga).

    python3 tools/export_icons.py        -> game/public/icons/<spell>.png
"""
from PIL import Image

from eqfiles import PUBLIC, need

# the game's spell -> (spells0N.tga, which icon on it)
SPELLS = {"wolf": (5, 0), "fireball": (2, 15), "whirlwind": (3, 13), "snare": (4, 28),
          "gate": (4, 13), "invis": (3, 29), "lightning": (5, 18), "icecomet": (2, 20)}


def main():
    out = PUBLIC / "icons"
    out.mkdir(parents=True, exist_ok=True)
    for name, (sheet, i) in SPELLS.items():
        im = Image.open(need("uifiles", "default_old", f"spells0{sheet}.tga")).convert("RGB")
        im.crop(((i % 6) * 40, (i // 6) * 40, (i % 6) * 40 + 40, (i // 6) * 40 + 40)).save(out / f"{name}.png")


if __name__ == "__main__":
    main()
