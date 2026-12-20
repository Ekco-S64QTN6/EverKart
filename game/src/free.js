// Giving things back to the graphics card: three.js keeps every geometry, material and texture it has
// drawn until told otherwise.
export const texturesOf = (o) => [o.material].flat().filter(Boolean).flatMap((m) => [...Object.values(m), ...Object.values(m.uniforms || {}).map((u) => u?.value)])
  .filter((v) => v?.isTexture);

// everything under `root` given back to the GPU: geometry, materials, their textures, bone textures
export function free(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    o.skeleton?.dispose();
    for (const t of texturesOf(o)) t.dispose();
    for (const m of [o.material, o.userData.solid].flat()) m?.dispose?.();
    if (o.isLight) o.dispose?.();
  });
}
