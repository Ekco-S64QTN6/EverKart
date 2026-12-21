// Fixed fields on real roads. No items, spells or rendering. Seat 1 uses full-skill
// steering as a reproducible player proxy. solo=1 runs each distinct profile.
// Usage: node tools/balance_check.mjs airplane seeds=3 cc=150
import { HOST, launch } from './browser.mjs';
const arg = (k, d) => Number(process.argv.find(a => a.startsWith(k+'='))?.split('=')[1] ?? d);
const tracks = process.argv.slice(2).filter(a => !a.includes('='));
if (!tracks.length) tracks.push('northkarana', 'unrest', 'erudsxing', 'airplane');
const options = { seeds: arg('seeds', 3), cc: arg('cc', 150), level: arg('level', 1), solo: arg('solo', 0) };
const browser = await launch({ width: 320, height: 180 });
try {
  for (const track of tracks) {
    const page = await browser.newPage();
    await page.goto(HOST + '/?mute&autopilot&nohud&seed=1&track=' + track);
    await page.waitForFunction(() => window.__app?.race, { timeout: 180000 });
    const rows = await page.evaluate(async ({ seeds, cc, level, solo }) => {
      const R = window.__app.race, { track: T, zone, groundAt } = R.stage;
      R.frame = () => {};
      const { Driver, raceDistance } = await import('/src/race.js');
      const { Kart, TUNING } = await import('/src/kart.js');
      const { RaceSim, gridSlots, placeOnGrid, STEP } = await import('/src/sim.js');
      const { makeRng } = await import('/src/rng.js');
      const { profileOf, ROSTER } = await import('/src/racers.js');
      const { SPEED_CLASSES, DIFFICULTY } = await import('/src/settings.js');
      const diff = DIFFICULTY[level], slots = gridSlots(T);
      TUNING.speedClass = SPEED_CLASSES.find(c => c.name === cc+'cc').speed;
      const codes = solo ? Object.keys(ROSTER).filter((code, i, all) => all.findIndex(c => ROSTER[c] === ROSTER[code]) === i) : ['HUM','GNM','OGM','ELM','IKM','HIF','TRM','BAM'];
      const results = [];
      for (let seed = 1; seed <= (solo ? codes.length : seeds); seed++) {
        const rnd = makeRng(solo ? 1 : seed);
        const lineup = solo ? [codes[seed-1]] : codes.map((_,i) => codes[(i+seed-1) % codes.length]);
        const ks = lineup.map(code => Object.assign(new Kart(0xffffff, code), { profile: profileOf(code) }));
        ks.forEach((k, i) => {
          placeOnGrid(k, slots[i], T, groundAt);
          k.lastHit = -10;
        });
        const drivers = ks.map((k, i) => new Driver(k,T,(i%3-1)*0.8, i ? Math.min(1,diff.skill+0.06*rnd()) : 1,
          {field:ks, rivals: i ? [ks[0]] : [], rnd, band:diff.band}));
        const s = new RaceSim({track:T, karts:ks, drivers, items:{preUpdate(){}, update(){}}, collider:zone.collider, laps:1,
          onRoad:(x,y,z) => R.stage.road(x,y,z), rnd, t:0});
        let hits=0, rescue=0, passes=0, gains=0, losses=0, near=0, samples=0, drafts=0, turbos=0, lifts=0, cpu=0;
        const order = {};
        while (s.t < 500 && !ks.every(k => k.finished)) {
          s.step();
          for (const {what, kart:k} of s.take()) {
            if (k.finished) continue;
            if (what === 'bump' || what === 'rescue') { k.lastHit = s.t; hits++; if (what==='rescue') rescue++; }
            if (what === 'turbo') turbos++;
            if (what === 'draft') drafts++;
          }
          if (s.steps%6) continue;
          const dist = ks.map(k => raceDistance(k,T) * T.step);
          let close = false;
          for (const [i,k] of ks.entries()) {
            if (k.finished) continue;
            if (i) { cpu++; if (k.input.throttle<1) lifts++; }
            for (let j=0;j<i;j++) {
              if (ks[j].finished) continue;
              const d = dist[i]-dist[j], id=i*10+j;
              if (!j && Math.abs(d)<40) close=true;
              // Count only changes from a clear lead to a clear deficit after the start.
              if (Math.abs(d)<8) continue;
              const lead = Math.sign(d);
              if (s.t>5 && order[id]===-lead && s.t-Math.max(k.lastHit,ks[j].lastHit)>2) {
                passes++;
                if (!j) { if (lead<0) gains++; else losses++; }
              }
              order[id]=lead;
            }
          }
          if (!ks[0].finished) { samples++; if (close) near++; }
        }
        results.push({driver:ks[0].name, sec:+ks[0].finishTime?.toFixed(2), home:ks.filter(k=>k.finished).length,
          passes,gains,losses,near:Math.round(100*near/samples),lift:cpu ? Math.round(100*lifts/cpu) : null,hits,rescue,drafts,turbos});
      }
      return results;
    }, options);
    console.log(JSON.stringify({track, ...options, rows}));
    await page.close();
  }
} finally { await browser.close(); }
