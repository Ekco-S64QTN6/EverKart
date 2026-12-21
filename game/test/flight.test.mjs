import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formation } from '../src/flight.js';

const sky = JSON.parse(readFileSync(new URL('../../tracks/airplane.json', import.meta.url)));

test('Sky patrols and flocks hold separate slots throughout the orbit', () => {
  for (const {title, roles} of sky.life) {
    for (const r of roles.filter(r=>r.does==='fly')) {
      const slots = formation({radius:r.reach[0], height:r.height, alt:r.alt[0], speed:r.speed[1], count:r.count, angle:0, dir:-1, flock:r.flock});
      for (const [i,a] of slots.entries()) for (const b of slots.slice(i+1)) {
        assert.equal(a.w,b.w);
        const separation = Math.hypot(a.R*Math.cos(a.ang) - b.R*Math.cos(b.ang), a.R*Math.sin(a.ang) - b.R*Math.sin(b.ang));
        assert.ok(separation > r.height, title + ' has only ' + separation + ' units between neighbours');
      }
    }
  }
});

test('Sky imports the intact red imp rig and leaves the windmill empty', () => {
  assert.equal(sky.npcs3d.find(s=>s.model==='IMP').from,'fearplane');
  assert.ok(!sky.life.some(v=>v.roles.some(r=>r.who.includes('DJI'))));
  assert.ok(sky.scenes.some(v=>v.model==='DJI' && v.name==='Sister of the Spire'));
});
