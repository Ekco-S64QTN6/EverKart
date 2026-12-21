// Draw an identical race frame repeatedly, including the readback used in film.mjs.
// A disappearing material must fail even when the draw call count stays constant.
// node tools/render_check.mjs [frames] [track:racer ...]
import { HOST, launch } from './browser.mjs';

const [count = 120, ...shots] = process.argv.slice(2);
const browser = await launch({ width: 1920, height: 1080 });
try {
  for (const shot of shots.length ? shots : ['northkarana:ELF_2', 'erudsxing:HIF_13', 'vpeak:ELF_2', 'airplane:HUF_13']) {
    const [track, racer] = shot.split(':');
    const page = await browser.newPage();
    page.on('pageerror', e => { console.error(e); process.exitCode = 1; });
    await page.goto(HOST + '/?mute&nointro&nohud&autopilot&weather=clear&seed=42&day=100000&track=' + track + '&racer=' + racer);
    await page.waitForFunction(() => window.__ek?.state, { timeout: 120000 });
    const result = await page.evaluate((count) => {
      const { renderer, sim, camera, scene, race, karts, THREE } = window.__ek;
      race.frame = () => {};
      window.__camFix = () => {
        if (race.stage.name === 'vpeak') return race.intro.shoot(3.72, camera, race.views[0].chase, karts, race.items);
        const k = karts[0], f = k.forward(), side = new THREE.Vector3(-f.z, 0, f.x);
        camera.position.copy(k.seen).addScaledVector(f, 10).addScaledVector(side, 1.6);
        camera.position.y += 3;
        camera.lookAt(k.seen.x, k.seen.y + 2.7, k.seen.z);
        camera.fov = 44;
        camera.updateProjectionMatrix();
      };
      race.draw(0, 0, 1, sim.order());
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const pixels = new Uint8Array(w * h * 4);
      let first, changes = 0, worst = 0;
      for (let i = 0; i < count; i++) {
        renderer.render(scene, camera);
        renderer.domElement.toDataURL('image/jpeg', 0.96);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (gl.getError() || gl.isContextLost()) throw Error('WebGL readback failed');
        first ??= pixels.slice();
        let changed = 0;
        for (let j = 0; j < pixels.length; j += 4) {
          if (Math.abs(pixels[j] - first[j]) + Math.abs(pixels[j+1] - first[j+1]) + Math.abs(pixels[j+2] - first[j+2]) > 45) changed++;
        }
        if (changed) changes++;
        worst = Math.max(worst, changed);
      }
      return { frames: count, changes, worst };
    }, Number(count));
    console.log(shot, result);
    if (result.changes) process.exitCode = 1;
    await page.close();
  }
} finally { await browser.close(); }
