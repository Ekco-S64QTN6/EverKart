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

  // what `file` carries, standing at `at`; `want`: the work it does, which brings its own tool
  // ('hammer', 'pick', 'shovel', 'axe', 'pole', 'lute', 'bow', 'broom')
  choose(file, at, want = null) {
    const tool = this.wardrobe.tool[want];
    if (tool) return { [want === 'lute' ? 'off' : 'main']: tool, style: { hammer: 'melee', pole: 'staff', lute: 'caster' }[want] ?? 'two', tool: want };
    const who = wearer(file) ?? { race: file.slice(3, 6), armor: 1 };
    const near = this.given.filter((g) => Math.hypot(g.x - at.x, g.z - at.z) < this.reach);
    const look = (c) => `${c.main ?? ''}/${c.off ?? ''}/${c.shield ?? ''}`;
    const taken = new Set(near.filter((g) => g.race === who.race && g.armor === who.armor).map((g) => g.look));
    const held = {};                                  // how many nearby hold each item
    for (const g of near) for (const i of g.items) held[i] = (held[i] || 0) + 1;

    let forms = [];
    if (want === 'bow') forms = [['rng', ['bow', null, null, 1]]];
    else {
      for (const c of classesFor(who.race, who.armor)) {
        const same = near.filter((g) => g.cls === c).length;           // a party is made of different classes
        for (const f of FORMS[c]) {
          const strong = f[0] === 'two' && BIG.includes(who.race.slice(0, 2)) ? 3 : 1;
          forms.push([c, f, (f[3] * strong) / FORMS[c].reduce((n, g) => n + g[3], 0) / (1 + 2 * same)]);
        }
      }
      forms = forms.map((f) => [f, -Math.log(1 - this.rnd()) / f[2]]).sort((a, b) => a[1] - b[1]).map(([f]) => f);   // (a weighted shuffle)
    }
    let best = null;
    for (const [cls, form] of forms) {
      for (const c of this.rnd.shuffle(this.combos(cls, form, who.armor))) {
        const again = taken.has(look(c)) ? 100 * near.filter((g) => g.race === who.race && g.armor === who.armor && g.look === look(c)).length : 0;
        const cost = again + (held[c.main] || 0) + (held[c.off] || 0) + (held[c.shield] || 0);
        if (!best || cost < best.cost) best = { ...c, cls, cost };
      }
      if (best && best.cost < 100) break;             // (the first style with something nobody nearby carries)
    }
    this.given.push({ ...who, x: at.x, z: at.z, cls: best.cls, look: look(best), items: [best.main, best.off, best.shield].filter(Boolean) });
    return { main: best.main, off: best.off, shield: best.shield, style: best.style, cls: best.cls };
  }
}
