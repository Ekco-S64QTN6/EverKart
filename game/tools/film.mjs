// Capture clean plates for the trailer, from the real race at a fixed simulation step.
// NO_HMR=1 dev server on port 5199. node game/tools/film.mjs work/trailer2 [names...]
import { HOST, launch } from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const [dir, ...only] = process.argv.slice(2);
const fps = +(process.env.FPS || 60), width = +(process.env.WIDTH || 1920);
fs.mkdirSync(dir, { recursive: true });
// Start is race time, or time into a programmed intro for scenic shots.
const shots = [
  ['ascent', 'airplane', 0, 3, 'intro', 'ELF_2'],
  ['grid', 'airplane', -3, 2.5, 'grid', 'ELF_2'],
  ['eyes', 'airplane', -2, 2, 'front', 'ELF_2'],
  ['launch', 'airplane', 0, 3, 'launch', 'ELF_2'],
  ['cover', 'northkarana', 0, 3, 'cover', 'OGM_3'],
  ['woods', 'gfaydark', 4, 2, 'race', 'ELF_2', 'wolf'],
  ['spires', 'northkarana', 0, 2.5, 'intro', 'ELF_2'],
  ['shore', 'erudsxing', 2, 2.5, 'shore', 'HUF_13'],
  ['snow', 'everfrost', 2, 3, 'race', 'TRM_3', 'icecomet'],
  ['fire', 'lavastorm', 3, 2.5, 'race', 'OGM_3', 'fireball'],
  ['dragon', 'vpeak', 3.3, 3, 'intro', 'BAM_3'],
  ['dungeon', 'vpeak', 4, 2.5, 'race', 'BAM_3', 'lightning'],
  ['split', 'oasis', 2.5, 3.5, 'split', 'HUM_3,DWM_2,ELF_2,OGM_1', 'fireball'],
  ['pack', 'northkarana', 0, 3.5, 'pack', 'OGM_3'],
  ['soar', 'airplane', 7.5, 3.5, 'lift', 'HIF_13'],
  ['spire', 'airplane', 3.22, 3, 'intro', 'HIF_13'],
  ['climb', 'airplane', 55, 3, 'race', 'HIF_13', 'wolf'],
  ['flight', 'airplane', 111, 3, 'bank', 'ELF_2'],
  ['hive', 'airplane', 181, 2.5, 'race', 'HUF_13'],
  ['eye', 'airplane', 6.42, 3, 'intro', 'HIF_13'],
  ['finish', 'airplane', 242, 5.5, 'race', 'ELM_1'],
  ['poster', 'airplane', 224, 1 / 60, 'poster', 'OGM_3'],
  ['finale', 'airplane', 1, 5, 'aerial', 'ELF_2'],
];

function prepare(shot) {
  const [, , from, secs, mode, , spell] = shot;
  const { race, renderer, sim, views, karts, items, camera, THREE } = window.__ek;
  race.frame = () => {};
  const { intro, stage } = race;
  const stationary = ['grid', 'intro', 'aerial'].includes(mode);
  const kart = karts[0], V = (x, y, z) => new THREE.Vector3(x, y, z);
  let u = 0;
  window.__camFix = () => {
    const v = u * u * (3 - 2 * u);
    if (mode === 'intro' || mode === 'grid') {
      const t = mode === 'intro' ? from + secs * u : intro.fly + intro.facts.GRID_T * u;
      intro.shoot(t, camera, views[0].chase, karts, items);
      return;
    }
    const f = kart.forward(), r = V(-f.z, 0, f.x);
    const at = (side, h, forward) => kart.seen.clone().addScaledVector(r, side).addScaledVector(f, forward).add(V(0, h, 0));
    const lens = (p, q, fov) => {
      camera.position.copy(at(...p)); camera.lookAt(at(...q));
      camera.fov = fov; camera.updateProjectionMatrix();
    };
    if (mode === 'pack') {
      const first = karts.at(-1), side = V(-first.forward().z, 0, first.forward().x);
      const mid = first.seen.clone().lerp(karts.at(-2).seen, 0.5);
      camera.position.copy(mid).addScaledVector(first.forward(), 17 + 8*v).addScaledVector(side, -6+9*u).add(V(0, 2.2 + 13*v, 0));
      camera.lookAt(mid.addScaledVector(first.forward(), -8*v).add(V(0, 2, 0)));
      camera.fov = 50; camera.updateProjectionMatrix();
    }
    if (mode === 'cover') lens([-4 - 3*u, 3.1 + u*2, 10-2*u], [3.6, 3.1, 2], 50);

    if (mode === 'poster') lens([-6, 5.7, 12.2], [4.2, 2.75, 1], 47);
    if (mode === 'front') lens([5 - 8 * u, 2.5 + u, 9 + v * 2], [0, 2.7, 0], 44);
    if (mode === 'launch') lens([-7 * (1 - v), 2.4 + 4 * v, -10 - 7 * v], [0, 2.6, 5 + v * 8], 60 + 20 * v);
    if (mode === 'shore') lens([9 + 2 * v, 4.1 + 5 * v, 10 - 8 * v], [-1, 2, 0], 60 + 5 * v);
    if (mode === 'lift') lens([5 + 24 * v, 8 + 55 * v, -18 - 42 * v], [0, 3, 19], 68);
    if (mode === 'bank') lens([-14 + 9 * u, 5 + 12 * v, -10 - 18 * v], [0, 2, 13], 66);
    if (mode === 'aerial') {
      camera.position.set(-1810 + 274 * u, 1370 + 170 * u, -660 + 230 * u);
      camera.lookAt(-740, 780, 165);
      camera.fov = 58;
      camera.updateProjectionMatrix();
    }
  };
  if (!stationary) {
    while (sim.t < from - 1 / 120) {
      sim.step(); sim.take();
      if (sim.t > from - 1.2) {
        for (const k of karts) k.draw(1);
        for (const view of views) view.chase.update(view.kart, 1 / 60, { top: 80 });
        stage.update(1 / 60, karts, views.map((q) => q.camera));
      }
    }
  }
  const canvas = renderer.domElement;
  window.snap = (i, fps) => {
    u = i / Math.max(1, fps * secs - 1);
    if (i && !stationary) {
      for (let j = 0; j < 60 / fps; j++) sim.step();
      race.news();
    }
    if (i === fps && spell) { kart.item = spell; items.use(kart); }
    race.draw(i * 1000 / fps, 1 / fps, 1, sim.order());
    if (renderer.getContext().isContextLost()) throw Error('lost WebGL');
    return canvas.toDataURL('image/jpeg', 0.96).split(',')[1];
  };
  return [canvas.width, canvas.height, kart.progress, intro.facts.sights];
}

async function shoot(shot) {
  const [name, track, , secs, mode, racer] = shot;
  const target = path.join(dir, name + '.mp4');
  const start = Date.now();
  if (60 % fps !== 0) throw Error('Capture rate must divide 60');
  const browser = await launch({ width, height: width * 9 / 16 });
  try {
    const page = await browser.newPage();
    const failures = [];
    page.on('pageerror', (e) => failures.push(e.message));
    page.on('response', r => { if (!r.ok() && r.status() !== 304) failures.push(r.url()); });
    const q = new URLSearchParams({ track, seed: 42, day: 100000, weather: name === 'snow' ? 'snow' : 'clear',
      players: mode === 'split' ? 4 : 1, racer });
    await page.goto(`${HOST}/?${q}&mute&nohud&autopilot&nointro`);
    await page.waitForFunction(() => window.__ek?.state, { timeout: 120000 });
    console.log(name, await page.evaluate(prepare, shot));
    if (mode === 'poster') {
      const still = await page.evaluate(() => window.snap(0, 60));
      fs.writeFileSync(path.join(dir, 'poster.jpg'), Buffer.from(still, 'base64'));
      return;
    }
    const enc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
      '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-threads', '5', '-preset', 'veryfast', '-crf', '13',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', target + '.part.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] });
    const closed = once(enc, 'close');
    try {
      for (let i = 0; i < Math.round(secs * fps); i++) {
        const b64 = await page.evaluate((i, fps) => window.snap(i, fps), i, fps);
        if (!enc.stdin.write(Buffer.from(b64, 'base64'))) await once(enc.stdin, 'drain');
      }
    } finally { enc.stdin.end(); }
    if ((await closed)[0]) throw Error('encode failed');
    if (failures.length) throw Error(failures.join(', '));
    fs.renameSync(target + '.part.mp4', target);
    console.log(name, (Date.now() - start) / 1000, 's');
  } finally { await browser.close().catch(() => {}); }
}
for (const shot of shots) {
  const file = shot[0] + (shot[4] === 'poster' ? '.jpg' : '.mp4');
  if (only.length ? !only.includes(shot[0]) : fs.existsSync(path.join(dir, file))) continue;
  try { await shoot(shot); } catch (e) { console.error(e.message); await shoot(shot); }
}
