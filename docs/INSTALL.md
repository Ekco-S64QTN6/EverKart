# Installing EverKart

EverKart is built on your own computer from **your own EverQuest files**: on Windows the Setup asks
where your EverQuest is and builds the game from it; on Linux you copy your EverQuest folder into the
project and run its installer.

- [What you need](#what-you-need)
- [Windows](#windows)
- [Linux](#linux)
- [Music](#music)
- [Updating](#updating)
- [Uninstalling](#uninstalling)
- [Troubleshooting](#troubleshooting)

## What you need

| | |
|---|---|
| **EverQuest** | your EverQuest game folder. EverKart is built and tested with [Project 1999](https://www.project1999.com/)'s client |
| **Disk space** | about 1.5 GB on Windows; about 2.5 GB on Linux (the project, its build and the AppImage) |
| **A graphics card** | any that runs WebGL 2 (practically all from the last decade) |
| **Linux only** | Python 3.10 or newer and Node.js 18 or newer; for the zones' music as EverQuest scored it, FluidSynth and a General MIDI soundfont. The installer checks for them and offers to install what is missing |

## Windows

1. **Get the Setup**, either way:
   - download the project (**Code → Download ZIP**), unpack it and double-click **`Install EverKart`**
     in its main folder: it downloads the Setup from the latest release (about 190 MB, checked against
     the release's fingerprint of it) and starts it. (The Setup is too big to be kept in the project
     itself: GitHub takes no file over 100 MB there.)
   - or download **`EverKart-Setup.exe`** from the
     [latest release](https://github.com/Ekco-S64QTN6/EverKart/releases/latest) yourself.
2. **The Setup** looks like any Windows setup:
   1. **Your EverQuest folder.** It usually finds it (Project 1999's usual places, Daybreak's and Sony's);
      otherwise **Browse** to the folder with `eqgame.exe` and the zone files in it. It checks that every
      file the game needs is there, and says which ones are missing if not.
   2. **Where to put EverKart:** by default your own Programs folder. No administrator rights needed.
   3. **Building:** the Setup builds the game from your EverQuest files with a progress bar: a few
      minutes. It brings everything it needs with it (its own Python, and FluidSynth with a soundfont
      for the zones' music): there is nothing else to install.
3. **Race:** EverKart is in your Start menu and on your desktop.

Your EverQuest folder is only read, never changed. The Setup holds nothing of EverQuest's: the game it
builds on your computer does, and is for you alone.

> [!NOTE]
> The installers are not code-signed (that needs a paid certificate), so Windows SmartScreen may warn
> about them the first time: choose **More info → Run anyway**.

From a command prompt: `EverKart-Setup.exe /EVERQUEST="D:\Games\EverQuest"` names the folder,
and `/SILENT` installs without questions once it knows it.

On Linux the same Setup is made with `cd game && npm run dist:win` (it needs Wine); `--test` also installs
it in a Windows of its own and builds the game there from `Everquest/`.

## Linux

1. **Get EverKart:** `git clone` the repository, or download the ZIP and unpack it.
2. **Copy your EverQuest folder** into the project's `Everquest/` folder, so that
   `Everquest/global_chr.s3d` exists. See [Everquest/README.md](../Everquest/README.md).
3. **Run the installer** from the project folder:

   ```bash
   ./install.sh
   ```

   The installer runs four steps:
   1. It checks for Python, Node.js and FUSE (which runs AppImages), and offers to
      install any that are missing with your package manager. Supported package managers are
      apt (Debian, Ubuntu, Mint), pacman (Arch, Manjaro), dnf (Fedora) and zypper (openSUSE).
   2. It sets up the build's Python packages in `.venv/`, inside the project.
   3. It builds the game: `game/release/EverKart-<version>.AppImage`.
   4. It installs it to `~/.local/share/everkart/`, adds **EverKart** to your applications menu
      (Games), and adds an `everkart` command.

| Option | |
|---|---|
| `--build-only` | build the AppImage, do not install it |
| `--yes` | install missing system packages without asking |
| `--uninstall` | remove the installed game |

Your EverQuest folder is somewhere else? Point the build at it instead of copying:
`EVERQUEST_DIR=~/Games/EverQuest ./install.sh`.

## Music

Two soundtracks (Options → Audio → Soundtrack):

- **DJ NeoBitz** (the default): his remixes of EverQuest's tunes, in the menus and on the tracks whose
  zone he remixed (North Karana, East Commonlands, Erud's Crossing, Greater Faydark, the Plane of
  Growth, the Plane of Mischief). The other tracks play EverQuest's own music.
- **EverQuest's own**: every zone's music as EverQuest scored it.

EverQuest's own music is played from the zones' MIDI files through **FluidSynth** and a **General MIDI
soundfont** while the game is built. The Windows Setup brings both. On Linux the installer offers them
(for example `fluidsynth fluid-soundfont-gm` on Debian or Ubuntu, `fluidsynth soundfont-fluid` on Arch);
`SOUNDFONT=/path/to/soundfont.sf2` picks another one. Without them, the tracks DJ NeoBitz did not remix
are silent.

## Updating

- **Windows:** when a new version is out, the game says so when it starts. **Update now** downloads the
  new Setup (and checks it is the file the release describes), installs it and rebuilds only what
  changed, then starts the game again. Options → Video → New versions turns the question off; the
  Setup can also simply be run again.
- **Linux:** get the new version (`git pull`, or download the ZIP again and keep your `Everquest`
  folder), then run `./install.sh` again. Only what changed is built again.

## Uninstalling

- **Linux:** `./install.sh --uninstall`
- **Windows:** Settings → Apps → EverKart → Uninstall

Your EverQuest files are never touched. Your settings live in `~/.config/EverKart/`
(Windows: `%APPDATA%\EverKart\`).

## Troubleshooting

| Problem | What to do |
|---|---|
| `no EverQuest files in .../Everquest` (Linux) | the EverQuest folder isn't in `Everquest/`: copy it so that `Everquest/global_chr.s3d` (or `Everquest/<folder>/global_chr.s3d`) exists |
| *There is no EverQuest in this folder* (Windows Setup) | choose the folder with `eqgame.exe` and the zone files in it |
| *EverKart could not be built* (Windows Setup) | it names the log with the whole story (`data\\work\\log\\` in EverKart's folder): [open an issue](../../../issues) and attach it |
| `missing EverQuest file: ...` | your EverQuest is missing a file the game uses. EverKart is built with Project 1999's files |
| The AppImage doesn't start (Linux) | it needs FUSE 2 (`libfuse2`, or `libfuse2t64` on Ubuntu 24.04+). Or run it with `--appimage-extract-and-run` |
| A black screen or very low frame rate | update your graphics drivers; EverKart needs WebGL 2 |
| Some tracks have no music | FluidSynth or a soundfont is missing: see [Music](#music) |
| Anything else | every session writes a log: Linux `~/.config/EverKart/logs/`, Windows `%APPDATA%\EverKart\logs\`. [Open an issue](../../../issues) and attach the newest one |
