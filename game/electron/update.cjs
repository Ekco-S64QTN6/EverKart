// New versions: the latest release on GitHub, what is new in it, and - on Windows - its Setup, downloaded,
// checked against the size and fingerprint GitHub gives for it, and run. The Setup knows the player's
// EverQuest folder from the first install: it updates the game, builds again only what changed, and
// starts the game once more. Elsewhere the player is shown where the new version is.
const { app, net } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const REPO = 'Ekco-S64QTN6/EverKart';
const PAGE = `https://github.com/${REPO}/releases/latest`;

// '0.3.1' > '0.3.0'
function newer(a, b) {
  const p = (v) => String(v).replace(/^v/, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// the release notes as lines of plain text (GitHub's are markdown)
function lines(body) {
  return String(body || '').split(/\r?\n/).map((l) => l.replace(/^#+\s*/, '').replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/^\s*[-*]\s+/, '• ').trimEnd())
    .filter((l, i, all) => l.trim() || (i > 0 && all[i - 1].trim())).slice(0, 60);
}

let found = null;
// -> { version, notes: [lines], page, install: true when this machine can update itself } or null
async function check() {
  if (!app.isPackaged && !process.env.EVERKART_UPDATES) return null;      // (development: never)
  const ask = new AbortController(), t = setTimeout(() => ask.abort(), 8000);
  try {
    const r = await net.fetch(process.env.EVERKART_UPDATES || `https://api.github.com/repos/${REPO}/releases/latest`,
      { headers: { accept: 'application/vnd.github+json', 'user-agent': 'EverKart' }, signal: ask.signal });
    if (!r.ok) return null;
    const rel = await r.json();
    if (rel.draft || rel.prerelease || !newer(rel.tag_name, app.getVersion())) return null;
    const setup = (rel.assets || []).find((a) => /^EverKart-Setup(-[\d.]+)?\.exe$/i.test(a.name));
    found = { version: String(rel.tag_name).replace(/^v/, ''), notes: lines(rel.body), page: rel.html_url || PAGE, setup };
    return { version: found.version, notes: found.notes, page: found.page, install: process.platform === 'win32' && !!setup };
  } catch {
    return null;                                     // (offline, GitHub busy: the game goes on)
  } finally { clearTimeout(t); }
}

// the Setup into the temporary folder, telling how far it is (0..1); a file that is not the one GitHub
// describes is thrown away
async function download(progress) {
  const a = found?.setup;
  if (!a) throw new Error('No update to download');
  const file = path.join(app.getPath('temp'), a.name), part = `${file}.part`;
  const r = await net.fetch(a.browser_download_url, { headers: { 'user-agent': 'EverKart' } });
  if (!r.ok) throw new Error(`The download did not start (${r.status})`);
  const out = fs.createWriteStream(part), hash = crypto.createHash('sha256'), reader = r.body.getReader();
  let got = 0, told = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      hash.update(value);
      if (!out.write(value)) await new Promise((ok) => out.once('drain', ok));
      if (got - told > 1 << 20) { told = got; progress(a.size ? got / a.size : 0); }
    }
  } finally { await new Promise((ok) => out.end(ok)); }
  const digest = `sha256:${hash.digest('hex')}`;
  if ((a.size && got !== a.size) || (a.digest && a.digest !== digest)) {
    fs.rmSync(part, { force: true });
    throw new Error('The download was not the file it should be: try again later');
  }
  fs.renameSync(part, file);
  progress(1);
  return file;
}

// the Setup, on its own (no questions: it knows the EverQuest folder), and this game closes for it
function install(file) {
  spawn(file, ['/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CLOSEAPPLICATIONS'], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => app.quit(), 300);
}

module.exports = { check, download, install, newer, lines, PAGE };
