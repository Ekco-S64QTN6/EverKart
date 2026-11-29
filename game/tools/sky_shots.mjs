// The sky, the fog and the light of a track at chosen hours of EverQuest's day: one shot each from
// the start, looking down the road and a little up (the horizon, the clouds, the sun or the moon)
//   node tools/sky_shots.mjs <track> <outdir> [hours...] [weather=rain|snow|clear] [look=<path point>] [up=<units>] [port=5199]
//   (needs the dev server; hours default to 6 9 12 15 18 21)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const args = process.argv.slice(2);
const [track, out] = args;
const opt = (k) => args.find((a) => a.startsWith(`${k}=`))?.split('=')[1];
const hours = args.slice(2).filter((a) => !a.includes('=')).map(Number);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: true, protocolTimeout: 600000,
  args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'], defaultViewport: { width: 1280, height: 720 } });
for (const h of hours.length ? hours : [6, 9, 12, 15, 18, 21]) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('[error]', e.message));
  const wx = opt('weather') ? `&weather=${opt('weather')}` : '';
  await page.goto(`http://localhost:${opt('port') ?? 5199}/?track=${track}&mute&nointro&nohud&hour=${h}${wx}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ek?.state?.t > -3, { timeout: 600000, polling: 200 });
  await page.evaluate((look, up) => {
    const { track, camera } = window.__ek, i = track.idx(look ?? track.start ?? 0);
    const a = track.path[i], b = track.path[track.idx(i + 30)];
    window.__camFix = () => { camera.position.set(a.x, a.y + 9, a.z); camera.lookAt(b.x, b.y + up, b.z); camera.fov = 70; camera.updateProjectionMatrix(); };
  }, opt('look') ? +opt('look') : null, opt('up') ? +opt('up') : 60);
  await new Promise((r) => setTimeout(r, 1500));
  const st = await page.evaluate(() => ({ hour: window.__ek.sky?.userData.hour, fog: window.__ek.scene.fog.color.getHexString() }));
  await page.screenshot({ path: `${out}/${track}_h${String(h).padStart(2, '0')}.png` });
  console.log(track, h, JSON.stringify(st));
  await page.close();
}
await browser.close();
