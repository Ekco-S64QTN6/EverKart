// One browser for all the headless tools: drawn on this machine's graphics card (SOFTWARE=1 without
// one), on the dev server at PORT (default 5199).
import puppeteer from 'puppeteer-core';

const GPU = ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'];
const SOFTWARE = ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'];

export const HOST = `http://localhost:${process.env.PORT || 5199}`;

export async function launch({ width = 960, height = 540, args = [] } = {}) {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: true,
    args: [...(process.env.SOFTWARE ? SOFTWARE : GPU), ...args], defaultViewport: { width, height }, protocolTimeout: 1800000 });
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async () => failFast(await newPage());
  return browser;
}

// a page that throws while a tool waits for it never gets there: stop waiting, and say why
function failFast(page) {
  const wait = page.waitForFunction.bind(page);
  let broke = null;
  page.on('pageerror', (e) => { broke ??= e; });
  page.waitForFunction = async (...args) => {
    let timer;
    const error = new Promise((_, no) => { timer = setInterval(() => { if (broke) no(new Error(`the page failed: ${broke.message}`)); }, 250); });
    try { return await Promise.race([wait(...args), error]); } finally { clearInterval(timer); }
  };
  return page;
}

// wait until the page has drawn n more frames (a moved camera, shown) - not a guessed pause
export function frames(page, n = 6) {
  return page.evaluate((n) => new Promise((done) => {
    const step = () => (n-- > 0 ? requestAnimationFrame(step) : done());
    step();
  }), n);
}
