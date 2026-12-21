// Shared by the race and npcview. The grip is the origin of the exported item mesh.
import * as THREE from 'three';

export const SOCKETS = { R: 'R_POINT_TRACK', L: 'L_POINT_TRACK', S: 'SHIELD_POINT_TRACK' };
export function attach(root, hand, item, turn = 0, yaw = 0) {
  let bone, forearm;
  root.traverse((o) => {
    if (o.name.endsWith(SOCKETS[hand])) bone = o;
    if (o.name === 'BAMFO_L_TRACK') forearm = o;
  });
  // The male Barbarian uses the Wood Elf's motions but lacks its shield node.
  // Use that rig's grip in forearm space, scaled for the Barbarian's longer arm.
  if (!bone && hand === 'S' && forearm) {
    bone = new THREE.Group();
    bone.name = 'BAMSHIELD_POINT_TRACK';
    bone.position.set(0.4, -0.25, -0.56);
    bone.rotation.z = -Math.PI / 2;
    forearm.add(bone);
  }
  if (!bone) return false;
  item.rotation.y = THREE.MathUtils.degToRad(yaw);
  item.rotation.z = THREE.MathUtils.degToRad(turn);
  bone.add(item);
  return true;
}
