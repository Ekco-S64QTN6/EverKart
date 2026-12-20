// Packaging the desktop app (electron-builder) for the system it is built on:
//   Linux    release/EverKart-<version>.AppImage
//   Windows  release/EverKart-Setup-<version>.exe   (an installer: Start menu + desktop shortcut)
// The game data inside it is built from your own EverQuest files (python3 tools/build.py), so the
// app you build is yours alone - do not share it.
const fs = require('node:fs'), path = require('node:path');

// On Linux the Windows installer can be built too, with Wine: npm run dist:win
//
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
  ...(own && fs.existsSync(SYSTEM_ELECTRON) ? { electronDist: SYSTEM_ELECTRON } : {}),
  linux: {
    target: ['AppImage'],
    category: 'Game',
    icon: 'brand/icon.png',
    artifactName: 'EverKart-${version}.${ext}',
  },
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'brand/icon.ico',
    artifactName: 'EverKart-Setup-${version}.${ext}',
    legalTrademarks: 'EverQuest is a trademark of Daybreak Game Company LLC. EverKart is a fan project, not affiliated with it.',
  },
  nsis: {
    oneClick: false,
    perMachine: false,                             // for one player (no administrator asked) unless they choose everyone
    allowToChangeInstallationDirectory: true,
    include: 'brand/installer.nsh',                // its words and colours
    installerIcon: 'brand/icon.ico',
    uninstallerIcon: 'brand/icon.ico',
    installerSidebar: 'brand/installerSidebar.bmp',
    uninstallerSidebar: 'brand/uninstallerSidebar.bmp',
    installerHeader: 'brand/installerHeader.bmp',
    installerLanguages: ['en_US'],
    uninstallDisplayName: 'EverKart',
    differentialPackage: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'EverKart',
    runAfterFinish: true,
  },
};
