// Who wears and carries what beside the track (src/loadout.js, src/wardrobe.json, the tracks' people)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { Loadouts, classesFor, levelOf, wearer } from '../src/loadout.js';
import { makeRng } from '../src/rng.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const wardrobe = read('../src/wardrobe.json');
const tracks = fs.readdirSync(new URL('../../tracks/', import.meta.url)).filter((f) => f.endsWith('.json') && f !== 'zone_headers.json')
  .map((f) => read(`../../tracks/${f}`));
const kit = (level, seed = 1) => new Loadouts(wardrobe, { level, rnd: makeRng(seed) });
const look = (g) => [g.main, g.off, g.shield, g.style === 'monk' && 'fists'].join('/');

test('no two of a race and sex in the same armor carry the same weapons near each other', () => {
  for (const [level, files] of [[0, ['pc_DWM_a1', 'pc_HUM_a0']], [1, ['pc_OGM_a2', 'pc_ELF_a2']], [2, ['pc_HUM_a3', 'pc_TRM_a3', 'pc_ERM_a13']]]) {
    const L = kit(level);
    for (const file of files) {
      const seen = new Set();
      for (let i = 0; i < 12; i++) {
        const g = look(L.choose(file, { x: i * 3, z: 0 }));
        assert.ok(!seen.has(g), `${file} at level ${level}: ${g} twice among ${i + 1}`);
        seen.add(g);
      }
    }
  }
});

test('when every combination is taken the least used comes round again', () => {
  const L = kit(0), count = {};
  for (let i = 0; i < 60; i++) { const g = look(L.choose('pc_ERM_a10', { x: 0, z: 0 })); count[g] = (count[g] || 0) + 1; }
  const n = Object.values(count);
  assert.ok(Math.max(...n) - Math.min(...n) <= 1, JSON.stringify(count));
});

test('far apart, the same weapons may be carried again', () => {
  const L = kit(2);
  for (let i = 0; i < 400; i++) L.choose('pc_HUM_a4', { x: i * 1000, z: 0 });
  assert.equal(L.given.filter((g) => g.look === '//').length > 100, true);      // monks mostly fight with their hands
});

test('the same seed arms a zone the same way', () => {
  const run = (seed) => { const L = kit(1, seed); return Array.from({ length: 30 }, (_, i) => look(L.choose(['pc_HUM_a2', 'pc_DWM_a2', 'pc_ELF_a1'][i % 3], { x: i, z: i }))); };
  assert.deepEqual(run(7), run(7));
  assert.notDeepEqual(run(7), run(8));
});

test('weapons suit the class: casters no shields, monks no swords, newbies nothing grand', () => {
  const L = kit(2);
  for (let i = 0; i < 40; i++) {
    const robe = L.choose('pc_HIF_a13', { x: i, z: 0 }), monk = L.choose('pc_HUM_a4', { x: i, z: 0 });
    assert.ok(!robe.shield && !robe.off && robe.style === 'caster');
    assert.ok(monk.style === 'monk' ? !monk.main : monk.main in wardrobe.two.staff);
  }
  const tier = Object.assign({}, ...Object.values(wardrobe.one), ...Object.values(wardrobe.two), wardrobe.shield, wardrobe.bow);
  const N = kit(0);
  for (let i = 0; i < 40; i++) {
    const g = N.choose('pc_ELF_a0', { x: i * 200, z: 0 });
    for (const it of [g.main, g.off, g.shield].filter(Boolean)) assert.equal(tier[it], 0, it);
  }
});

test('a worker holds the tool of the trade', () => {
  const L = kit(0);
  assert.equal(L.choose('pc_DWM_a1', { x: 0, z: 0 }, 'pick').main, wardrobe.tool.pick);
  assert.equal(L.choose('pc_DWM_a1', { x: 0, z: 0 }, 'pick').main, wardrobe.tool.pick);
  assert.equal(L.choose('pc_ELF_a1', { x: 0, z: 0 }, 'bow').off, 'IT4');
});

test('every race wears only what one of its classes can', () => {
  for (const t of tracks) {
    const named = JSON.stringify(t).match(/"pc_[^"]+"/g) || [];
    for (const f of new Set([...named.map((n) => n.slice(1, -1)), ...wardrobe.visitors])) {
      const w = wearer(f);
      assert.ok(w, `${t.name}: ${f} is not pc_<race>_a<armor>`);
      assert.ok(classesFor(w.race, w.armor).length, `${t.name}: no class of ${w.race} wears armor ${w.armor}`);
      if (w.armor >= 10) assert.match(w.race, /^(HU|ER|HI|DA|GN)[MF]$/, `${t.name}: ${f} (that race has no caster in robes)`);
      if (w.armor === 4) assert.match(w.race, /^HU[MF]$/, `${t.name}: ${f} (only humans are monks)`);
    }
    assert.ok(t.people?.length >= 5, `${t.name}: who adventures here (people)?`);
  }
});

test('a zone level comes from what its people wear', () => {
  const level = Object.fromEntries(tracks.map((t) => [t.name, levelOf(t.people)]));
  for (const t of ['butcher', 'gfaydark', 'northkarana', 'everfrost']) assert.equal(level[t], 0, t);
  for (const t of ['oasis', 'ecommons', 'lavastorm', 'unrest']) assert.equal(level[t], 1, t);
  for (const t of ['vpeak', 'veeshan', 'kael', 'fearplane', 'hateplane', 'growthplane', 'mischiefplane']) assert.equal(level[t], 2, t);
});

test('dress nearby guards and workers as a group, counting even bare hands and tools', () => {
  const L = kit(0), at = { x: 1, z: 1 };
  const assign = (role, opts = {}) => L.dress(L.outfits('pc_HUM_a3', role), at, { role, ...opts });
  const workers = [assign('mine', { gear: 'pick' }), assign('mine', { gear: 'pick' })];
  assert.deepEqual(workers.map((s) => s.file), ['pc_HUM_a0', 'pc_HUM_a1']);
  const merchants = [assign('trade', { unarmed: true }), assign('trade', { unarmed: true })];
  assert.notEqual(merchants[0].file, merchants[1].file);
  const guards = Array.from({ length: 12 }, () => assign('guard'));
  assert.ok(guards.every(({ gear, file }) => gear.shield && gear.main && /_a[23]$/.test(file)));
  assert.equal(new Set(guards.map(({ file, gear }) => file + look(gear))).size, 12);
  assert.deepEqual(L.outfits('pc_HUM_a4'), ['pc_HUM_a4']);
  const robe = L.dress(L.outfits('pc_ERM_a13', 'chant'), at, { role: 'chant' });
  assert.ok(robe.gear.main in wardrobe.two.staff);
  assert.deepEqual(kit(2).outfits('pc_DWF_a0'), ['pc_DWF_a2', 'pc_DWF_a3']);
});
