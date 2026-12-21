# Race Norrath trailer

Run these commands from the project root after building the game data. The dev server should be running on port 5199 with `NO_HMR=1`. The capture uses the game's WebGL renderer and the race simulation at 60 steps per second. It needs Chromium and FFmpeg.

```sh
node game/tools/render_check.mjs
node game/tools/film.mjs work/trailer2
node game/tools/trailer/art.mjs work/trailer2
.venv/bin/python game/tools/trailer/mix.py
.venv/bin/python game/tools/trailer/cut.py
```

The MP4 and thumbnail land in `work/trailer2/`. The last step verifies the frame count of every shot before joining. To replace shots, pass their names after the capture directory, then give the editor their zero-based cut numbers followed by `assemble`. Use a fresh capture directory when changing game assets. The capture skips existing plates by default.

The video shows a development build. Keep release links and the description accurate for the build available to viewers.
