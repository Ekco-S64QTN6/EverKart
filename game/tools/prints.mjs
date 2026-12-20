// A fingerprint of every track built here: its road and the zone it runs through, as a kart meets them
// (not its people, its music or its light). Two players can race a track together when both games have
// the same one (src/net/protocol.js). Runs before every app build.
//   node tools/prints.mjs      -> public/prints.json   { track: fingerprint }
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const PUB = fileURLToPath(new URL('../public/', import.meta.url)), SHOW = ['title', 'sub', 'npcs', 'people', 'music', 'scenes', 'vignettes', 'life', 'laps', 'skins'];

// the zone's triangles, to the hundredth of a unit (its textures may be packed differently elsewhere)
const zones = {};
function zone(file) {
  if (zones[file]) return zones[file];
  const buf = readFileSync(`${PUB}zones/${file}`), n = buf.readUInt32LE(12), g = JSON.parse(buf.subarray(20, 20 + n)), bin = buf.subarray(28 + n), h = createHash('sha256');
  const read = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType], w = { SCALAR: 1, VEC3: 3 }[a.type], at = (v.byteOffset || 0) + (a.byteOffset || 0);
    const get = { 5121: 'getUint8', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType], d = new DataView(bin.buffer, bin.byteOffset), step = v.byteStride || size * w, out = new Int32Array(a.count * w);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < w; c++) out[k * w + c] = Math.round(d[get](at + k * step + c * size, true) * (a.componentType === 5126 ? 100 : 1));
    return out;
  };
  for (const m of g.meshes) for (const p of m.primitives) { h.update(read(p.attributes.POSITION)); if (p.indices !== undefined) h.update(read(p.indices)); }
  return (zones[file] = h.digest('hex'));
}

const out = {};
for (const f of readdirSync(`${PUB}tracks`).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(readFileSync(`${PUB}tracks/${f}`)), file = d.zone.endsWith('.glb') ? d.zone : `${d.zone}.glb`;
  if (!d.path || !existsSync(`${PUB}zones/${file}`)) continue;
  const road = Object.fromEntries(Object.entries(d).filter(([k]) => !SHOW.includes(k)));
  out[f.slice(0, -5)] = createHash('sha256').update(JSON.stringify(road)).update(zone(file)).digest('hex').slice(0, 16);
}
writeFileSync(`${PUB}prints.json`, JSON.stringify(out, null, 1));
console.log(`fingerprints of ${Object.keys(out).length} tracks`);
