// EverKart desktop app: a fullscreen game window that serves the built game from the
// app:// scheme (so fetch / glTF loading work exactly as on a web server).
//
//   everkart                     title screen
//   everkart --track=kael        straight into a race (also --autopilot, --mute, --laps=N)
//   everkart --windowed          start in a window instead of fullscreen
//   EVERKART_DEV=1 everkart      load the Vite dev server instead of dist/
const { app, BrowserWindow, protocol, net, ipcMain, Menu, dialog, shell } = require('electron');
const path = require('node:path');
const url = require('node:url');
const lan = require('./lan.cjs');
const update = require('./update.cjs');

if (process.env.EVERKART_DEBUG) {          // headless testing: software GL, page console to stdout
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}

if (process.platform === 'win32') app.setAppUserModelId('io.github.everkart');   // the taskbar: one button with the shortcut's own icon

// races between machines (src/net/): their addresses on the network itself, not names made up to hide
// them (those do not resolve everywhere) - only the player invited ever sees one
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

const DIST = path.join(__dirname, '..', 'dist');
// the game's data: inside the app (dist/, a copy of game/public: the Linux app, development), or - the
// Windows game - beside the program, in data\public, which its Setup builds from the player's EverQuest
// files (tools/build.py): the program itself carries nothing of EverQuest's
const DATA = path.join(process.env.EVERKART_DATA || path.join(path.dirname(process.execPath), 'data'), 'public');
const built = () => fs.existsSync(path.join(DIST, 'tracks')) || fs.existsSync(path.join(DATA, 'built.json'));
const args = process.argv.slice(1);
const flag = (name) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const value = (name) => flag(name)?.split('=')[1];

function query() {
  const q = new URLSearchParams();
  if (value('track')) q.set('track', value('track'));
  if (value('racer')) q.set('racer', value('racer'));
  for (const f of ['autopilot', 'mute']) if (flag(f)) q.set(f, '');
  if (value('laps')) q.set('laps', value('laps'));
  const s = q.toString();
  return s ? `?${s}` : '';
}

// Every session writes a log (~/.config/EverKart/logs/everkart-<time>.log, the last 10 kept):
// the page's console, errors, renderer / GPU crashes and hangs, and the game's heartbeat (track,
// race time, fps, memory every few seconds) - after a crash or a hard lock, its last lines say
// what was going on.
const fs = require('node:fs');
let logFile = null;
function log(...parts) {
  const line = `${new Date().toISOString()} ${parts.join(' ')}\n`;
  if (process.env.EVERKART_DEBUG) process.stdout.write(line);
  if (logFile) try { fs.appendFileSync(logFile, line); } catch { /* the log must never take the game down */ }
}
function openLog() {
  try {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    const old = fs.readdirSync(dir).filter((f) => f.startsWith('everkart-')).sort();
    for (const f of old.slice(0, Math.max(0, old.length - 9))) fs.rmSync(path.join(dir, f), { force: true });
    logFile = path.join(dir, `everkart-${new Date().toISOString().replace(/[:.]/g, '-')}.log`);
    log('EverKart', app.getVersion(), 'electron', process.versions.electron, 'args', JSON.stringify(args));
  } catch (e) { console.error('no log file:', e); }
}
app.on('child-process-gone', (e, d) => log('[crash] child process gone:', d.type, d.reason, 'exit', d.exitCode, d.name || ''));
process.on('uncaughtException', (e) => log('[crash] main process:', e.stack || e));

app.whenReady().then(() => {
  openLog();
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    const name = decodeURIComponent(pathname);
    let file = path.normalize(path.join(DIST, name));
    if (!file.startsWith(DIST)) return new Response('forbidden', { status: 403 });
    if (!fs.existsSync(file)) {
      file = path.normalize(path.join(DATA, name));
      if (!file.startsWith(DATA)) return new Response('forbidden', { status: 403 });
    }
    return net.fetch(url.pathToFileURL(file).toString());
  });
  Menu.setApplicationMenu(null);
  if (!built()) {
    log('[data] not built:', DATA);
    const pick = dialog.showMessageBoxSync({ type: 'info', title: 'EverKart', buttons: ['Get the Setup', 'Close'], defaultId: 0, cancelId: 1,
      message: 'EverKart has not been built from your EverQuest files yet',
      detail: 'Run EverKart\'s Setup: it asks where your EverQuest folder is, checks it has the files the game needs, and builds the game from them.' });
    if (pick === 0) shell.openExternal(update.PAGE);
    app.quit();
    return;
  }
  const win = new BrowserWindow({
    width: 1600, height: 900, title: 'EverKart', backgroundColor: '#000000', icon: path.join(__dirname, '..', 'brand', 'icon.png'),
    fullscreen: !flag('windowed'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: false },
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  ipcMain.on('quit', () => { log('quit'); app.quit(); });
  ipcMain.on('fullscreen', (e, on) => { if (win.isFullScreen() !== on) win.setFullScreen(on); });
  ipcMain.on('log', (e, line) => log(line));
  // a new version (update.cjs): what it is, then on Windows its Setup, downloaded and run
  ipcMain.handle('update:check', () => update.check());
  ipcMain.handle('update:get', async () => {
    try {
      const file = await update.download((f) => win.webContents.send('update:progress', f));
      log('[update] running', file);
      update.install(file);
      return { ok: true };
    } catch (e) { log('[update]', e.message); return { ok: false, why: e.message }; }
  });
  ipcMain.on('update:page', () => shell.openExternal(update.PAGE));
  // a race hosted here: its door on the local network, open only while there is a room (src/net/online.js)
  let door = null, asks = 0;
  const waiting = new Map();
  ipcMain.on('lan:answer', (e, id, code) => { waiting.get(id)?.(typeof code === 'string' ? code : null); waiting.delete(id); });
  const ask = (code) => new Promise((ok) => {
    const id = ++asks;
    waiting.set(id, ok);
    setTimeout(() => { if (waiting.delete(id)) ok(null); }, 7000);
    win.webContents.send('lan:knock', id, code);
  });
  ipcMain.handle('lan:open', async () => {
    try { door ??= await lan.open(ask); return lan.addresses(); } catch (e) { log('[net] the door would not open:', e.message); return []; }
  });
  ipcMain.handle('lan:close', () => { door?.close(); door = null; });
  ipcMain.handle('lan:knock', (e, address, code) => lan.knock(address, code));
  win.webContents.on('console-message', (e, level, message) => log(`[page${typeof level === 'number' && level >= 2 ? ' ' + ['', '', 'warn', 'error'][level] : ''}]`, e.message ?? message ?? e));
  win.webContents.on('did-fail-load', (e, code, desc, u) => log('[load failed]', code, desc, u));
  win.webContents.on('render-process-gone', (e, d) => log('[crash] renderer gone:', d.reason, 'exit', d.exitCode));
  win.webContents.on('unresponsive', () => log('[hang] the game window stopped responding'));
  win.webContents.on('responsive', () => log('[hang] responding again'));
  win.on('closed', () => log('window closed'));
  if (process.env.EVERKART_DEBUG) {
    // EVERKART_SHOTS="20,40" EVERKART_SHOTDIR=/tmp/x : screenshots + race state at those seconds
    const fs = require('node:fs');
    for (const sec of (process.env.EVERKART_SHOTS || '').split(',').filter(Boolean)) {
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(process.env.EVERKART_SHOTDIR || '.', `app_${sec}.png`), img.toPNG());
        const st = await win.webContents.executeJavaScript('JSON.stringify(window.__ek?.state ?? null)');
        log(`[state ${sec}s]`, st);
      }, Number(sec) * 1000);
    }
  }
  win.loadURL(process.env.EVERKART_DEV ? `http://localhost:5199/${query()}` : `app://game/index.html${query()}`);
});
app.on('window-all-closed', () => app.quit());
