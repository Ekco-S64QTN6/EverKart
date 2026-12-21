// Follow a planned route in both directions. Every pursuer samples the same clock,
// in units of distance, so spacing also holds on the first frame and after a long cull.
import * as THREE from 'three';

export function laneAt(L, d) {
  let lo = 0, hi = L.cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (L.cum[m] < d) lo = m;
    else hi = m;
  }
  const u = THREE.MathUtils.clamp((d - L.cum[lo]) / (L.cum[hi] - L.cum[lo] || 1), 0, 1);
  const a = L.pts[lo], b = L.pts[hi];
  return { p: a.clone().lerp(b, u), fwd: b.clone().sub(a).setY(0).normalize() };
}

export function trainAt(lane, distance, offset) {
  const period = 2 * lane.len;
  const phase = ((distance % period) + period) % period;
  const d = Math.min(phase, period - phase);
  const { p, fwd } = laneAt(lane, d);
  if (phase >= lane.len) fwd.negate();
  // Return on the opposite side. Blend across at the ends instead of jumping sideways.
  const side = (1.55 + offset) * THREE.MathUtils.smoothstep(Math.min(d, lane.len - d), 0, 4);
  p.x -= side * fwd.z;
  p.z += side * fwd.x;
  return { p, fwd };
}
