// Two players on two machines, for the checks: each a browser of its own, with one clipboard between
// them (the chat they would send each other codes by), driven through the real screens.
import { HOST, frames, launch } from './browser.mjs';
import fs from 'node:fs';

export function players(out, query = '', expected = /$^/) {   // expected: what the browsers may complain of
  fs.mkdirSync(out, { recursive: true });
  const errors = [], chat = { text: '' }, tally = { failed: 0 };
  const check = (name, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more !== '' ? `  (${more})` : ''}`); if (!ok) tally.failed++; };

  async function machine(name) {
    const browser = await launch({ width: 1120, height: 630, args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] }), page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !expected.test(m.text())) errors.push(`${name}: ${m.text().slice(0, 300)}`); });
    await page.exposeFunction('__copy', (t) => { chat.text = t; });
    await page.exposeFunction('__paste', () => chat.text);
    await page.evaluateOnNewDocument(() => {
      localStorage.clear();
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => window.__copy(t), readText: () => window.__paste() } });
    });
    await page.goto(`${HOST}/?mute${query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__app?.front, { timeout: 60000 });
    await frames(page, 20);
    const me = { browser, page, name,
      key: async (k) => { await page.keyboard.press(k); await frames(page, 4); },
      heading: () => page.evaluate(() => document.querySelector('.fe-screen.on h1')?.textContent),
      says: () => page.evaluate(() => document.querySelector('.fe-screen.on .fe-says')?.textContent),
      row: (text) => page.evaluate((t) => { const e = [...document.querySelectorAll('.fe-screen.on .fe-opt')].find((r) => r.textContent.includes(t)); e?.click(); return !!e; }, text),
      until: (f, ...a) => page.waitForFunction(f, { timeout: 120000, polling: 100 }, ...a),
      race: (f) => page.evaluate(`(() => { const R = window.__app.race, S = R.sim, K = S.karts; return (${f}); })()`),
      shot: async (n) => { await frames(page, 20); await page.screenshot({ path: `${out}/${n}_${name}.png` }); } };
    // title -> main menu -> Online -> a racer
    await me.key('Enter');
    await page.evaluate(() => [...document.querySelectorAll('.fe-screen.on *')].find((e) => e.children.length === 0 && e.textContent.trim() === 'Online').click());
    await frames(page, 20);
    return me;
  }
  const done = () => { check('no errors', errors.length === 0, errors.slice(0, 4).join(' || ')); console.log(tally.failed ? `${tally.failed} failed` : 'all good'); return tally.failed ? 1 : 0; };
  return { machine, check, chat, errors, done };
}
