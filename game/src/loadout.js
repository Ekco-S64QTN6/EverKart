// Who carries what beside the track. Every player character gets a class its race can be and its
// armor suits (a wizard in robes, a warrior in plate, a druid in leather), then weapons that class
// uses, as fine as its zone's players carry. No two of the same race and sex in the same armor hold
// the same weapons near each other until every combination is taken. The same seed dresses a zone
// the same way every time (rng.js); nothing here needs EverQuest's files (game/test/loadout.test.mjs).

// EverQuest's races (the first two letters of a model code) and the classes each can be
const CLASSES = {
  HU: ['war', 'pal', 'shd', 'rng', 'rog', 'mnk', 'brd', 'dru', 'clr', 'int'], BA: ['war', 'shm', 'rog'],
  ER: ['pal', 'shd', 'clr', 'int'], EL: ['war', 'rng', 'rog', 'dru', 'brd'], HI: ['pal', 'clr', 'int'],
  DA: ['war', 'shd', 'rog', 'clr', 'int'], HA: ['war', 'pal', 'rng', 'rog', 'dru', 'brd'], DW: ['war', 'pal', 'clr', 'rog'],
  TR: ['war', 'shd', 'shm'], OG: ['war', 'shd', 'shm'], HO: ['war', 'rog', 'dru', 'clr'], GN: ['war', 'rog', 'clr', 'int'],
};
const PLATE = ['war', 'pal', 'shd', 'clr', 'brd'], CHAIN = [...PLATE, 'rng', 'rog', 'shm'], LEATHER = [...CHAIN, 'dru'];
// how each class fights: [style, what is in hand, what is in the other, how often]
const FORMS = {
  war: [['melee', ['slash', 'axe', 'blunt'], 'shield', 4], ['two', ['slash', 'axe', 'blunt'], null, 3], ['dual', ['slash', 'axe'], ['slash', 'pierce'], 2]],
  pal: [['melee', ['slash', 'blunt'], 'shield', 3], ['two', ['slash'], null, 2]],
  shd: [['melee', ['slash', 'axe'], 'shield', 2], ['two', ['slash', 'scythe'], null, 3]],
  clr: [['melee', ['blunt'], 'shield', 4], ['two', ['blunt'], null, 1]],
  brd: [['melee', ['slash', 'pierce'], 'shield', 1], ['dual', ['slash', 'pierce'], ['slash', 'pierce'], 2]],
  rng: [['dual', ['slash'], ['slash'], 3], ['bow', null, null, 2]],
  rog: [['dual', ['pierce'], ['pierce', 'slash'], 4], ['pierce', ['pierce'], null, 1]],
  shm: [['spear', ['spear'], null, 2], ['melee', ['blunt'], 'shield', 2]],
  dru: [['melee', ['scimitar'], 'shield', 3], ['staff', ['staff'], null, 2]],
  mnk: [['monk', null, null, 3], ['staff', ['staff'], null, 1]],
  int: [['caster', ['staff'], null, 5], ['caster', ['pierce'], null, 1]],
};
// the strongest races swing the big ones
const BIG = ['OG', 'TR', 'BA'];

// 'pc_HUM_a3' -> { race: 'HUM', armor: 3 }
export function wearer(file) {
  const m = /^pc_([A-Z]{3})_a(\d+)$/.exec(file);
  return m && { race: m[1], armor: +m[2] };
}
// the classes a race can be in that armor (0 cloth: anyone starting out; 10-16 a caster's robes)
export function classesFor(race, armor) {
  const all = CLASSES[race.slice(0, 2)] || ['war'];
  if (armor >= 10) return ['int'];
  if (armor === 4) return ['mnk'];
  const worn = { 1: LEATHER, 2: CHAIN, 3: PLATE }[armor];
  return worn ? all.filter((c) => worn.includes(c)) : all.filter((c) => c !== 'mnk');
}
// how far a zone's players have come, from what its people wear: 0 a newbie zone, 1, 2 a raid's
export function levelOf(people = []) {
  const worn = people.map(wearer).filter((w) => w && w.armor < 4).map((w) => w.armor);
  const mean = worn.length ? worn.reduce((a, b) => a + b, 0) / worn.length : 1.5;
  return mean < 1.2 ? 0 : mean < 2.3 ? 1 : 2;
}

export class Loadouts {
  // wardrobe: wardrobe.json; level: levelOf(the zone's people); reach: how near counts as "near each other"
  constructor(wardrobe, { level = 1, rnd, reach = 130 }) {
    Object.assign(this, { wardrobe, level, rnd, reach, given: [] });
  }

  // every item anyone could be given
  items() {
    const W = this.wardrobe;
    return [...new Set([W.one, W.two].flatMap((h) => Object.values(h)).concat(W.shield, W.bow).flatMap((o) => Object.keys(o)).concat(Object.values(W.tool)))];
  }

  // the items of these kinds a character may carry: as fine as its zone and its armor allow
  pool(hand, kinds, armor) {
    const W = this.wardrobe, top = armor >= 10 ? this.level : Math.min(this.level + (armor >= 3 ? 1 : 0), Math.max(armor, this.level ? 1 : 0), 2);
    const low = this.level === 2 ? 1 : 0;
    const of = hand === 'shield' ? [W.shield] : kinds.map((k) => W[hand][k]).filter(Boolean);
    const all = [...new Set(of.flatMap((o) => Object.entries(o)).filter(([, tier]) => tier >= low && tier <= Math.max(top, low)).map(([n]) => n))];
    return all.length ? all : [...new Set(of.flatMap((o) => Object.keys(o)))];
  }

  // everything this character could carry in this style: [{ main, off, shield, style }]
  combos(cls, [style, main, second], armor) {
    if (style === 'monk') return [{ style }];
    if (style === 'bow') return Object.keys(this.wardrobe.bow).map((b) => ({ style, off: b }));
    const hand = ['two', 'spear', 'staff'].includes(style) || (style === 'caster' && main.includes('staff')) ? 'two' : 'one';
    const mains = this.pool(hand, main, armor);
    const base = { style, cls };
    if (!second) return mains.map((m) => ({ ...base, main: m }));
    if (second === 'shield') return mains.flatMap((m) => this.pool('shield', null, armor).map((s) => ({ ...base, main: m, shield: s })));
    const offs = this.pool('one', second, armor);
    return mains.flatMap((m) => offs.map((o) => ({ ...base, main: m, off: o })));
  }

  // The track names the population and special robes. Jobs and level decide which
  // bodies to load. Prefer the author's choice on the first appearance.
  outfits(file, role) {
    const w = wearer(file);
    if (!w || w.armor === 4) return [file];
    const sets = this.wardrobe.armor;
    let choices = [sets.town, sets.field, sets.raid][this.level];
    if (w.armor >= 10) choices = [w.armor, ...sets.robe];
    else if (['guard', 'pace', 'raid'].includes(role)) choices = sets.raid;
    else if (role === 'chant' && w.armor === 3) choices = sets.raid;
    else if (['hammer', 'mine', 'chop', 'dig', 'fish', 'haul', 'trade', 'shop', 'craft', 'cook', 'fletch', 'play', 'chant', 'cast'].includes(role)) choices = sets.town;
    else if (role === 'shoot') choices = sets.field;
    return [...new Set([w.armor, ...choices])].filter((a) => choices.includes(a)).map((a) => `pc_${w.race}_a${a}`);
  }

  // Assign the whole outfit at the point of placement. Search even the more
  // common bodies before repeating a combination, including tools and bare hands.
  dress(files, at, { role, gear, unarmed } = {}) {
    const near = this.given.filter((g) => Math.hypot(g.x - at.x, g.z - at.z) < this.reach);
    const count = (file) => near.filter((g) => g.file === file).length;
    const held = {};
    for (const g of near) for (const i of g.items) held[i] = (held[i] || 0) + 1;
    let best;
    for (const file of [...files].sort((a, b) => count(a) - count(b))) {
      const who = wearer(file), taken = near.filter((g) => g.file === file);
      for (const choices of this.options(who, near, role, gear, unarmed)) {
        for (const c of this.rnd.shuffle(choices)) {
          const items = [c.main, c.off, c.shield], look = items.join('/');
          const repeats = taken.filter((g) => g.look === look).length;
          const cost = items.reduce((n, i) => n + (held[i] ?? 0), 0);
          if (!best || repeats < best.repeats || (repeats === best.repeats && cost < best.cost)) {
            best = { file, ...who, items: items.filter(Boolean), look, cls: c.cls, outfit: c, cost, repeats };
          }
        }
        if (best?.repeats === 0) break;
      }
      if (best?.repeats === 0) break;
    }
    this.given.push({ ...best, x: at.x, z: at.z });
    return { file: best.file, gear: unarmed ? null : best.outfit };
  }

  choose(file, at, gear = null) { return this.dress([file], at, { gear }).gear; }

  *options(who, near, role, want, unarmed) {
    if (unarmed) { yield [{}]; return; }
    const tool = this.wardrobe.tool[want];
    if (tool) {
      yield [{ [want === 'lute' ? 'off' : 'main']: tool, style: { hammer: 'melee', pole: 'staff', lute: 'caster' }[want] ?? 'two', tool: want }];
      return;
    }
    let classes = classesFor(who.race, who.armor);
    const guard = ['guard', 'pace'].includes(role);
    const ritual = ['chant', 'cast', 'kite'].includes(role);
    const wanted = classes.filter((c) => ritual ? ['int', 'dru', 'shm', 'clr'].includes(c)
      : guard ? ['war', 'pal', 'shd'].includes(c) : role === 'spar' ? c !== 'int' : true);
    if (wanted.length) classes = wanted;
    const forms = [];
    for (const cls of classes) {
      const same = near.filter((g) => g.cls === cls).length;
      let styles = FORMS[cls];
      if (want === 'bow') {
        if (!['rng', 'war', 'rog', 'pal', 'shd'].includes(cls)) continue;
        styles = [['bow', null, null, 1]];
      } else if (guard) styles = styles.filter((f) => f[2] === 'shield');
      else if (ritual && ['dru', 'int'].includes(cls)) styles = [['caster', ['staff'], null, 1]];
      else if (role === 'spar' || role === 'raid') styles = styles.filter((f) => f[0] !== 'bow');
      const total = styles.reduce((n, f) => n + f[3], 0);
      for (const f of styles) {
        const strong = f[0] === 'two' && BIG.includes(who.race.slice(0, 2)) ? 3 : 1;
        const weight = (f[3] * strong) / total / (1 + 2 * same);
        forms.push({ cls, f, order: -Math.log(1 - this.rnd()) / weight });
      }
    }
    for (const { cls, f } of forms.sort((a, b) => a.order - b.order)) {
      yield this.combos(cls, f, who.armor).map((c) => ({ ...c, cls }));
    }
    if (!forms.length) yield [{}];  // an incompatible authored job leaves the hands free
  }
}
