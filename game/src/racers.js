// Who drives how. Every racer has an archetype (how their kart handles), a personality (how they
// race when the computer drives them) and a favourite spell (one they save for the right moment).
// All of it is decided here, by racer code, for all 49 racers: the male and female of a race drive
// alike, armor changes nothing, and there is no random fallback (a code not in the table is a
// mistake the tests catch). Every machine in an online race works the same profile out from the
// racer's code, so nothing about it goes over the network.
//
// A kart's speed is composed, never written over: the engine class (TUNING.speedClass) x the
// archetype (kart.profile, here) x the computer's skill and rubber band (kart.maxSpeedScale /
// accelScale, race.js Driver) x a spell's effect (kart.effectScale, items.js). TUNING itself is
// the same for everyone and nothing changes it per kart.

// top speed, acceleration, steering, grip, mass: 1 is the balanced kart
export const ARCHETYPES = {
  balanced: { name: 'Balanced', top: 1.0, accel: 1.0, steer: 1.0, grip: 1.0, mass: 1.0,
    about: 'No weakness: the kart to learn on' },
  heavy: { name: 'Heavy', top: 1.06, accel: 0.88, steer: 0.92, grip: 0.95, mass: 1.3,
    about: 'Highest top speed, slow off the line, shoves the others aside' },
  quick: { name: 'Quick', top: 0.97, accel: 1.18, steer: 0.96, grip: 0.88, mass: 0.92,
    about: 'Fastest off the line and out of every corner; slides if pushed' },
  light: { name: 'Lightweight', top: 0.92, accel: 1.1, steer: 1.14, grip: 1.18, mass: 0.78,
    about: 'Turns tightest and holds the road; easily knocked about' },
};

// How a computer racer races (race.js Driver): apex - how far into the inside of a bend it cuts
// (0.45 is the plain line); corner - speed it dares through a bend; gain - how sharply it steers
// at its line; reach / eager - how far ahead it starts a pass and how little faster it needs to be;
// wide - room it leaves passing; drift - how often it drifts a long bend, and how long the bend
// must be; block - covers its line when someone is close behind; lean - leans on a kart beside it;
// cast - spells: 'early' at once, 'patient' holds them for the best moment.
export const PERSONALITIES = {
  aggressive: { name: 'Aggressive', apex: 0.55, corner: 1.04, gain: 2.6, reach: 28, eager: 1, wide: 6.5, drift: 0.6, driftLong: 5, block: false, lean: 0.5, cast: 'early' },
  defensive: { name: 'Defensive', apex: 0.4, corner: 0.99, gain: 2.4, reach: 20, eager: 4, wide: 8, drift: 0.4, driftLong: 5, block: true, lean: 0, cast: 'patient' },
  technical: { name: 'Technical', apex: 0.62, corner: 1.03, gain: 2.2, reach: 22, eager: 3, wide: 7.5, drift: 0.5, driftLong: 5, block: false, lean: 0, cast: 'normal' },
  power: { name: 'Power', apex: 0.3, corner: 0.97, gain: 2.4, reach: 26, eager: 2, wide: 7.5, drift: 0.25, driftLong: 6, block: false, lean: 0.25, cast: 'normal' },
  opportunist: { name: 'Opportunist', apex: 0.45, corner: 1.01, gain: 2.5, reach: 30, eager: 0.5, wide: 7, drift: 0.5, driftLong: 5, block: false, lean: 0, cast: 'early' },
  drifter: { name: 'Drifter', apex: 0.5, corner: 1.0, gain: 2.4, reach: 24, eager: 3, wide: 7.5, drift: 1, driftLong: 3, block: false, lean: 0, cast: 'normal' },
  conservative: { name: 'Conservative', apex: 0.4, corner: 0.95, gain: 2.2, reach: 18, eager: 5, wide: 9, drift: 0.3, driftLong: 6, block: false, lean: 0, cast: 'patient' },
  tactical: { name: 'Tactical', apex: 0.5, corner: 1.0, gain: 2.4, reach: 22, eager: 3, wide: 7.5, drift: 0.5, driftLong: 5, block: true, lean: 0, cast: 'patient' },
};

// every racer: [archetype, personality, favourite spell] - by race, the two of a race alike
const RACES = {
  // the player races
  Human: ['balanced', 'tactical', 'gate'],
  Barbarian: ['heavy', 'aggressive', 'wolf'],            // a shaman's Spirit of Wolf
  Erudite: ['balanced', 'technical', 'fireball'],        // wizards
  'Wood Elf': ['quick', 'drifter', 'snare'],             // rangers and druids
  'High Elf': ['light', 'technical', 'gate'],
  'Dark Elf': ['quick', 'opportunist', 'invis'],
  'Half Elf': ['balanced', 'drifter', 'wolf'],           // bards
  Dwarf: ['heavy', 'defensive', 'whirlwind'],
  Troll: ['heavy', 'power', 'snare'],
  Ogre: ['heavy', 'aggressive', 'whirlwind'],
  Halfling: ['light', 'opportunist', 'wolf'],            // druids
  Gnome: ['light', 'technical', 'lightning'],            // tinkers and wizards
  Iksar: ['quick', 'tactical', 'snare'],                 // shamans and necromancers
  // EverQuest's own people and creatures
  Gypsy: ['quick', 'drifter', 'whirlwind'],
  Dervish: ['quick', 'aggressive', 'snare'],
  Halas: ['heavy', 'defensive', 'wolf'],
  Coldain: ['heavy', 'conservative', 'icecomet'],
  Kerran: ['quick', 'opportunist', 'wolf'],
  Orc: ['balanced', 'aggressive', 'snare'],
  Goblin: ['light', 'opportunist', 'fireball'],
  Gnoll: ['balanced', 'power', 'snare'],
  Vampire: ['quick', 'tactical', 'invis'],
  'Lord of Hate': ['heavy', 'power', 'lightning'],
  Froglok: ['light', 'drifter', 'gate'],
  Skeleton: ['light', 'aggressive', 'icecomet'],
  'Mischief Jester': ['light', 'drifter', 'whirlwind'],
  'Neriak Guard': ['balanced', 'defensive', 'snare'],
  'Faydark Ranger': ['quick', 'technical', 'fireball'],
  'Felwithe Guard': ['balanced', 'conservative', 'lightning'],
  Zombie: ['balanced', 'power', 'snare'],
  Dread: ['heavy', 'aggressive', 'lightning'],
};

// racer code -> its race in the table (the codes of drivers/index.json, tools/export_drivers.py)
export const ROSTER = {
  HUM: 'Human', HUF: 'Human', BAM: 'Barbarian', BAF: 'Barbarian', ERM: 'Erudite', ERF: 'Erudite',
  ELM: 'Wood Elf', ELF: 'Wood Elf', HIM: 'High Elf', HIF: 'High Elf', DAM: 'Dark Elf', DAF: 'Dark Elf',
  HAM: 'Half Elf', HAF: 'Half Elf', DWM: 'Dwarf', DWF: 'Dwarf', TRM: 'Troll', TRF: 'Troll',
  OGM: 'Ogre', OGF: 'Ogre', HOM: 'Halfling', HOF: 'Halfling', GNM: 'Gnome', GNF: 'Gnome',
  IKM: 'Iksar', IKF: 'Iksar', QCM: 'Gypsy', QCF: 'Gypsy', BGM: 'Dervish', HLM: 'Halas', HLF: 'Halas',
  COM: 'Coldain', COF: 'Coldain', KEM: 'Kerran', KEF: 'Kerran', ORC: 'Orc', GOB: 'Goblin', GNN: 'Gnoll',
  VSM: 'Vampire', VSF: 'Vampire', DVM: 'Lord of Hate', FRG: 'Froglok', IKS: 'Skeleton',
  RIM: 'Mischief Jester', NGM: 'Neriak Guard', GFM: 'Faydark Ranger', FEM: 'Felwithe Guard',
  ZOM: 'Zombie', DEN: 'Dread',
};

const made = new Map();
// a racer's profile (frozen, shared): { code, race, archetype, name, top, accel, steer, grip, mass,
// style, personality, signature }. A code with no entry (a kart with no racer: the tests' karts) is
// balanced; the roster test makes sure every real racer has one.
export function profileOf(code) {
  if (made.has(code)) return made.get(code);
  const race = ROSTER[code], [arch, style, signature] = RACES[race] ?? ['balanced', 'tactical', null];
  const p = Object.freeze({ code, race: race ?? null, archetype: arch, ...ARCHETYPES[arch], style, personality: PERSONALITIES[style], signature });
  made.set(code, p);
  return p;
}
export const BALANCED = profileOf(null);

// the racer select screen's bars, 0..1 across the four archetypes: speed, acceleration, handling,
// weight (an archetype at the bottom of one still shows a sliver)
const span = (f) => { const v = Object.values(ARCHETYPES).map(f); return [Math.min(...v), Math.max(...v)]; };
const RANGES = { speed: span((a) => a.top), accel: span((a) => a.accel), handling: span((a) => a.steer + a.grip), weight: span((a) => a.mass) };
export function statBars(p) {
  const at = (v, [lo, hi]) => 0.15 + 0.85 * (v - lo) / (hi - lo);
  return { speed: at(p.top, RANGES.speed), accel: at(p.accel, RANGES.accel), handling: at(p.steer + p.grip, RANGES.handling), weight: at(p.mass, RANGES.weight) };
}
