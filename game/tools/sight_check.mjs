// Individual NPC sightlines from the chase camera along the racing line.
// Samples moving actors at a brisk pace. Flags for inspection, not a proof of invisibility
// (an intro, another lap or a player on another line may see a different pose).
import { HOST, launch } from './browser.mjs';
import { TRACK_IDS } from './tracks.mjs';
const queue = process.argv.slice(2);
if (!queue.length) queue.push(...TRACK_IDS);
const browser = await launch({ width: 480, height: 270 });
async function inspect(track) {
  const page = await browser.newPage();
  const warnings = [];
  page.on('console', m => { if (/life "|vignette "|failed to load/i.test(m.text())) warnings.push(m.text()); });
  try {
    await page.goto(HOST+'/?mute&nohud&autopilot&seed=42&track='+track);
    await page.waitForFunction(() => window.__ek?.state, { timeout:180000 });
    const report = await page.evaluate(() => {
      const { race, track:t, npcs, views, zone, eqfx, cast, THREE, scene } = window.__ek;
      race.frame = () => {};
      const { chase, camera } = views[0], pace = 100;
      const actors = npcs.placed.map(s => ({s, seen:0, overlap:0, pos:s.npc.position.toArray().map(Math.round)}));
      const aim = new THREE.Vector3(), dir = aim.clone(), screen = aim.clone();
      const start = t.open ? t.start : 0;
      for (let j=start; j<(t.open ? t.finish : t.n); j+=3) {
        const f=t.tangent(j), p=t.path[j], dt=t.step*3/pace;
        const k = {forward:()=>f.clone(), progress:j, seen:p, pos:p, speed:pace, seenYaw:Math.atan2(f.x,-f.z), vel:f.clone().multiplyScalar(pace)};
        chase.update(k,dt,{hold:j===start,top:pace});
        camera.updateMatrixWorld();
        npcs.update(dt,[k],eqfx,[camera]);
        const visible = [];
        for (const a of actors) {
          const {s} = a;
          if (!s.npc.visible || !s.shown) continue;
          const pos = a.world = s.aboard ? s.npc.getWorldPosition(new THREE.Vector3()) : s.npc.position;
          const d = pos.distanceTo(camera.position);
          if (d > Math.min(scene.fog.far*0.8, s.height*40, 650)) continue;
          for (const h of [0.55,0.82]) {
            aim.copy(pos).y+=s.height*h;
            screen.copy(aim).project(camera);
            if (Math.abs(screen.x)>1 || Math.abs(screen.y)>1 || Math.abs(screen.z)>1) continue;
            const dist=dir.subVectors(aim,camera.position).length();
            if (cast(zone.collider,camera.position,dir.divideScalar(dist),dist-0.5)) continue;
            a.seen+=dt;
            visible.push(a);
            break;
          }
        }
        for (const a of visible) if (visible.some(b => a!==b && a.world.distanceTo(b.world)<0.31*(a.s.height+b.s.height))) a.overlap+=dt;
      }
      const label = a => [a.s.life?.v.title || a.s.name || a.s.file,a.s.life?.does||'',a.pos.join(',')];
      return {total:actors.length, hidden:actors.filter(a=>!a.seen).map(label),
        close:actors.filter(a=>a.overlap>0.35).map(label)};
    });
    console.log(JSON.stringify({track,...report, warnings}));
  } finally { await page.close(); }
}
try {
  await Promise.all([0,1].map(async () => {while (queue.length) await inspect(queue.shift());}));
} finally { await browser.close(); }
