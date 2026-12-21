// Slipstream is earned by holding a line behind moving traffic. The charge belongs
// to the driver. Only the resulting mini-turbo needs to travel over the network.
export const DRAFT = { charge: 0.8, duration: 1.05, cooldown: 5.5 };

export function slipstream(k, field, dt, pace) {
  k.draftCool = Math.max(0, k.draftCool - dt);
  if (k.finished || k.spin > 0 || k.slow > 0 || k.boost > 0 || k.turbo > 0 ||
      k.driftHeld || k.input.drift || k.offRoad || k.input.throttle <= 0 ||
      k.draftCool > 0 || k.speed < pace * 0.55) {
    k.draft = 0;
    return false;
  }
  const trailing = field.some(o => {
    if (o === k || o.finished || o.spin > 0 || o.invis > 0 || o.offRoad ||
        Math.abs(o.pos.y-k.pos.y) > 6 || Math.cos(o.yaw-k.yaw) < 0.92) return false;
    const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z;
    const x = Math.sin(o.yaw), z = -Math.cos(o.yaw);
    const gap = x*dx + z*dz;
    return gap >= 5 && gap <= 33 && Math.abs(x*dz - z*dx) < 3.7 + gap*0.07 && o.speed > pace*0.55;
  });
  k.draft = Math.max(0, k.draft + (trailing ? 1 : -2) * dt / DRAFT.charge);
  if (k.draft < 1 - 1e-8) return false;
  k.draft = 0;
  k.draftCool = DRAFT.cooldown;
  k.turbo = DRAFT.duration;
  return true;
}
