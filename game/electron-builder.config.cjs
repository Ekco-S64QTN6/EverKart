// Packaging the desktop app (electron-builder):
//   Linux    release/EverKart-<version>.AppImage - with the game data inside it, built from your own
//            EverQuest files (python3 tools/build.py): the app you build is yours alone, do not share it
//   Windows  release/win-unpacked/, the program alone (no data): tools/windows/build.sh puts it in the
//            Setup, which builds the data on the player's own computer from their EverQuest files
const fs = require('node:fs'), path = require('node:path');

// A system Electron 39 (e.g. Arch Linux's electron39 package) packages offline in seconds;
// anywhere else, and for another system, electron-builder downloads the same Electron release.
const SYSTEM_ELECTRON = '/usr/lib/electron39', own = !process.argv.some((a) => ['--win', '-w', '--mac', '-m'].includes(a));
// Wine gets a folder of its own for this, never the player's ~/.wine, and makes no menu entries
if (!own && process.platform === 'linux') {
  process.env.WINEPREFIX = path.join(__dirname, 'node_modules', '.cache', 'wine');
  process.env.WINEDLLOVERRIDES = 'winemenubuilder.exe=d;mscoree=;mshtml=';
  fs.mkdirSync(process.env.WINEPREFIX, { recursive: true });
}

module.exports = {
  appId: 'io.github.everkart',
  productName: 'EverKart',
  copyright: 'EverKart contributors. EverQuest is a trademark of Daybreak Game Company LLC.',
  directories: { output: 'release', buildResources: 'brand' },   // (brand/: the icon and the installer's pictures, tools/brand.mjs)
  files: ['dist/**/*', 'electron/**/*.cjs', 'brand/icon.png', 'package.json'],
  asar: false,
  electronVersion: '39.8.10',
  // Electron's own words (its menus, error pages) in English only: the game is in English, and the other 54
  // languages are 45 MB of the Windows Setup's download (a language left out falls back to English)
  electronLanguages: ['en-US'],
  ...(own && fs.existsSync(SYSTEM_ELECTRON) ? { electronDist: SYSTEM_ELECTRON } : {}),
  linux: {
    target: ['AppImage'],
    category: 'Game',
    icon: 'brand/icon.png',
    artifactName: 'EverKart-${version}.${ext}',
  },
  win: {
    target: [{ target: 'dir', arch: ['x64'] }],
    icon: 'brand/icon.ico',
    legalTrademarks: 'EverQuest is a trademark of Daybreak Game Company LLC. EverKart is a fan project, not affiliated with it.',
  },
};
