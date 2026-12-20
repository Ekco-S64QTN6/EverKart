// One seed, one race: everything that decides a race (the rivals, how they drive, the weather, the
// spells out of the gems) draws from a generator made here, so the same seed and the same driving
// give the same race - on this machine again, or on every machine of a race played together.
// What only looks different (sparks, a fidget, an onlooker's cheer) may use Math.random().
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {                               // mulberry32
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = (n) => Math.floor(next() * n);
  next.pick = (list) => list[next.int(list.length)];
  next.shuffle = (list) => {                         // a shuffled copy
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) { const j = next.int(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  };
  return next;
}
export const newSeed = () => Math.floor(Math.random() * 4294967296);
// a seed from a name (the same scene dressed the same way every time: npcs.js)
export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
