#!/usr/bin/env bash
# EverKart's Windows Setup, built on Linux with Wine:  game/release/EverKart-Setup.exe (+ .sha256), the two
# files a release carries; and "Install EverKart.exe" in the project's main folder, which downloads the
# latest release's Setup and starts it (install-everkart.iss: the Setup is too big for the repository).
#
#   tools/windows/build.sh            build them
#   tools/windows/build.sh --test     then install the Setup in a Windows of its own (Wine), with Everquest/ as
#                                     the EverQuest folder: the game is built there, and its tracks'
#                                     fingerprints are compared with this machine's (online races need them
#                                     the same). Then "Install EverKart.exe" fetches it from a pretend GitHub
#                                     here and updates that install with it.
#   Releasing: gh release create v<version> game/release/EverKart-Setup.exe game/release/EverKart-Setup.exe.sha256
#
# What goes in: the game's program without any data (Electron, for Windows), a Python of its own with the
# build's packages, tools/ and tracks/, FluidSynth and a General MIDI soundfont (EverQuest's own music).
# Nothing of EverQuest's: the Setup builds the game on the player's computer from their own files.
#
# Needs wine, xvfb-run, curl, unzip, node (game/node_modules) and the project's .venv (./install.sh makes it).
# Downloads, once, into EVERKART_WINBUILD (default ~/.cache/everkart-winbuild): Python for Windows and its
# packages, Inno Setup, FluidSynth, the soundfont - each checked against its known fingerprint.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/../.."
ROOT=$PWD
VERSION=$(node -p "require('./game/package.json').version")
CACHE=${EVERKART_WINBUILD:-${XDG_CACHE_HOME:-$HOME/.cache}/everkart-winbuild}
STAGE=$CACHE/stage ART=$CACHE/art DL=$CACHE/dl
export WINEPREFIX=$CACHE/prefix WINEDEBUG=-all WINEDLLOVERRIDES="winemenubuilder.exe=d;mscoree=;mshtml="
PY=$ROOT/.venv/bin/python
mkdir -p "$DL" "$ROOT/game/release"
say() { printf '\n== %s\n' "$*"; }
wine_() { xvfb-run -a -s "-screen 0 1280x800x24" wine "$@"; }
win() { winepath -w "$1" 2>/dev/null; }
[ -x "$PY" ] || { echo "no .venv: run ./install.sh first" >&2; exit 1; }

# name, address, sha256
fetch() {
  [ -f "$DL/$1" ] && echo "$3  $DL/$1" | sha256sum -c --quiet - 2>/dev/null && return
  say "downloading $1"
  curl -fL --retry 3 -o "$DL/$1.part" "$2"
  echo "$3  $DL/$1.part" | sha256sum -c --quiet - || { echo "$1 is not the file it should be" >&2; exit 1; }
  mv "$DL/$1.part" "$DL/$1"
}
fetch python-embed.zip https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip 4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3
fetch innosetup.exe https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c
fetch fluidsynth-win64.zip https://github.com/FluidSynth/fluidsynth/releases/download/v2.6.4/fluidsynth-v2.6.4-win10-x64-cpp11.zip c61d0a5df1228b67efed6d7265ca51075153f6d7edb5d38bbb5fc4b806282ac4
fetch MuseScore_General.sf3 https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3 5b85b6c2c61d10b2b91cddd41efcce7b25cd31c8271d511c73afafbef20b6fa3
fetch MuseScore_General_License.md https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General_License.md 5ad8d737e13c7f01f5b9674872a82a92b4ba253603e8ed14b9db12293550b4b9

say "Python's packages, for Windows"
"$PY" -m pip download -q --disable-pip-version-check --only-binary=:all: --platform win_amd64 --python-version 3.12 --implementation cp \
  -r tools/windows/requirements.txt -d "$DL/wheels"

say "the program, without any data (Electron for Windows)"
( cd game && EVERKART_NODATA=1 npx vite build --logLevel warn && npx electron-builder --config electron-builder.config.cjs --win dir --x64 >/dev/null )
APP=$ROOT/game/release/win-unpacked
[ -f "$APP/EverKart.exe" ] || { echo "electron-builder made no EverKart.exe" >&2; exit 1; }
# (the Linux app's dist/ comes back with its data at the next npm run dist)

say "staging"
rm -rf "$STAGE" && mkdir -p "$STAGE"
cp -r "$APP/." "$STAGE/"
mkdir -p "$STAGE/python" "$STAGE/tools" "$STAGE/tracks" "$STAGE/game/src" "$STAGE/fluidsynth" "$STAGE/licences"
unzip -q "$DL/python-embed.zip" -d "$STAGE/python"
mkdir -p "$STAGE/python/Lib/site-packages"
for w in "$DL"/wheels/*.whl; do unzip -q -o "$w" -d "$STAGE/python/Lib/site-packages"; done
find "$STAGE/python/Lib/site-packages" -depth \( -name tests -o -name __pycache__ \) -type d -exec rm -rf {} +   # (not "testing": numpy.testing is imported by scipy)
# the Python of its own finds its packages and the tools (its ._pth is all it reads)
printf 'python312.zip\n.\nLib\\site-packages\n..\\tools\nimport site\n' > "$STAGE/python/python312._pth"
cp tools/*.py tools/needs.txt "$STAGE/tools/"
cp tracks/*.json "$STAGE/tracks/"
cp game/src/wardrobe.json "$STAGE/game/src/"
unzip -q -j "$DL/fluidsynth-win64.zip" '*/bin/*' -d "$STAGE/fluidsynth"
cp "$DL/MuseScore_General.sf3" "$STAGE/fluidsynth/"
cp LICENSE "$STAGE/licences/EverKart.txt"
cp "$DL/MuseScore_General_License.md" "$STAGE/licences/MuseScore_General.md"
cp "$STAGE/python/LICENSE.txt" "$STAGE/licences/Python.txt" 2>/dev/null || true
cat > "$STAGE/licences/README.txt" <<'E'
EverKart is MIT-licensed (EverKart.txt). It carries, unchanged:
  Electron (MIT; its own licences beside EverKart.exe), Python 3.12 (PSF licence: Python.txt) and the
  Python packages numpy, scipy, Pillow, matplotlib and soundfile (their licences in python\Lib\site-packages\*.dist-info),
  FluidSynth 2.6.4 (LGPL 2.1, https://github.com/FluidSynth/fluidsynth - source there), the MuseScore General
  soundfont (MIT: MuseScore_General.md), DJ NeoBitz's remixes of EverQuest's music (credited in the game).
None of EverQuest's files are in it: Setup builds the game from the player's own.
E

# nothing of EverQuest's may be in it
bad=$(cd "$STAGE" && find . \( -name '*.glb' -o -name '*.s3d' -o -name 'prints.json' -o -path '*/dist/tracks*' -o -path '*/dist/zones*' -o -path '*/dist/music*' -o -path '*/dist/npcs*' \) | head)
[ -z "$bad" ] || { echo "EverQuest's data in the Setup: $bad" >&2; exit 1; }

say "the pictures"
mkdir -p "$ART"
"$PY" - "$ROOT/game/brand" "$ART" <<'E'
import sys
from PIL import Image
brand, art = sys.argv[1:]
side, small = Image.open(f"{brand}/wizard.bmp").convert("RGB"), Image.open(f"{brand}/wizard-small.bmp").convert("RGB")
for scale in (100, 150, 200, 300):
    side.resize((164 * scale // 100, 314 * scale // 100), Image.LANCZOS).save(f"{art}/wizard-{scale}.bmp")
    small.resize((55 * scale // 100, 55 * scale // 100), Image.LANCZOS).save(f"{art}/small-{scale}.bmp")
E
cp game/brand/icon.ico "$ART/"

if [ ! -d "$WINEPREFIX/drive_c" ]; then
  say "a Windows of its own (Wine)"
  wine_ wineboot -i >/dev/null 2>&1 || true
  wineserver -w
  # its Desktop, Documents ... plain folders: never links into this computer's own
  find "$WINEPREFIX/drive_c/users" -maxdepth 2 -type l -print0 | while IFS= read -r -d '' l; do rm -- "$l"; mkdir -- "$l"; done
fi
ISCC=$CACHE/inno/ISCC.exe
if [ ! -f "$ISCC" ]; then
  say "Inno Setup"
  wine_ "$DL/innosetup.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CURRENTUSER "/DIR=$(win "$CACHE/inno")"
fi

say "the Setup"
wine_ "$ISCC" /Qp "/DVersion=$VERSION" "/DStage=$(win "$STAGE")" "/DArt=$(win "$ART")" "/O$(win "$ROOT/game/release")" "$(win "$ROOT/tools/windows/installer.iss")"
SETUP=$ROOT/game/release/EverKart-Setup.exe
( cd "$ROOT/game/release" && sha256sum EverKart-Setup.exe > EverKart-Setup.exe.sha256 )
ls -l "$SETUP"

say "Install EverKart.exe (the main folder's)"
wine_ "$ISCC" /Qp "/DArt=$(win "$ART")" "/O$(win "$ROOT")" "$(win "$ROOT/tools/windows/install-everkart.iss")"
ls -l "$ROOT/Install EverKart.exe"

if [ "${1:-}" = "--test" ]; then
  say "installing it in Wine, and building the game there from Everquest/"
  T='C:\EverKartTest'
  rm -rf "$WINEPREFIX/drive_c/EverKartTest"
  time wine_ "$SETUP" /VERYSILENT /SUPPRESSMSGBOXES /NOSTART=1 "/DIR=$T" "/EVERQUEST=$(win "$ROOT/Everquest")" "/LOG=$(win "$CACHE/setup.log")"
  D=$WINEPREFIX/drive_c/EverKartTest/data/public
  [ -f "$D/built.json" ] || { echo "not built: see $CACHE/setup.log" >&2; tail -20 "$CACHE/setup.log" >&2; exit 1; }
  SAME=0
  "$PY" - "$D/prints.json" "$ROOT/game/public/prints.json" <<'E' || SAME=1
import json, sys
a, b = (json.load(open(f)) for f in sys.argv[1:])
same = [t for t in a if a[t] == b.get(t)]
print(f"fingerprints: {len(same)} of {len(a)} tracks the same as this machine's" + ("" if len(same) == len(a) else f"; different: {sorted(set(a) - set(same))}"))
sys.exit(len(same) != len(a))
E

  say "Install EverKart.exe: the Setup from a pretend GitHub here, over that install (the EverQuest folder remembered)"
  PORT=8765
  "$PY" -m http.server "$PORT" --bind 127.0.0.1 --directory "$ROOT/game/release" >/dev/null 2>&1 & SERVER=$!
  trap 'kill $SERVER 2>/dev/null' EXIT
  sleep 1
  rm -f "$CACHE/update.log"
  wine_ "$ROOT/Install EverKart.exe" /VERYSILENT /SUPPRESSMSGBOXES "/FROM=http://127.0.0.1:$PORT" "/LOG=$(win "$CACHE/install.log")" \
    "/SETUP=/VERYSILENT /SUPPRESSMSGBOXES /NOSTART=1 /DIR=$T /LOG=$(win "$CACHE/update.log")"
  grep -q "Installation process succeeded" "$CACHE/update.log" 2>/dev/null && [ -f "$D/built.json" ] \
    || { echo "Install EverKart.exe did not update it: see $CACHE/install.log and update.log" >&2; tail -20 "$CACHE/install.log" >&2; exit 1; }
  echo "Install EverKart.exe: downloaded the Setup, checked it, and it updated the game"
  exit $SAME
fi
