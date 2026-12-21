// A flight shares angular velocity. Independent random speeds on intersecting
// circles used to collect even a well spaced patrol into a single clump.
export function formation({ radius, height, alt, dir, angle, speed, count, flock }) {
  const rows = Math.ceil((count - 1) / 2);
  const spread = Math.min(Math.max(8, 0.95 * height), radius * 0.54 / Math.max(1, rows));
  return Array.from({ length: count }, (_, k) => {
    const row = Math.ceil(k / 2), side = k % 2 ? 1 : -1;
    // Stay in an echelon behind the lead, or patrol distinct sectors of a ring.
    // Stagger height as well so that a side-on view doesn't hide the other wing.
    const offset = flock ? side * row * spread : Math.sin(k * 2.4) * radius * 0.085;
    const phase = flock ? row * Math.min(0.62, 1.6 * spread / radius) : k * Math.PI * 2 / count;
    const rise = flock ? side * row * spread * 0.42 : Math.sin(k * 2.4) * Math.min(height * 0.54, alt * 0.32);
    return { R: radius + offset, alt: alt + rise, ang: angle - dir * phase, w: speed / radius * dir };
  });
}
