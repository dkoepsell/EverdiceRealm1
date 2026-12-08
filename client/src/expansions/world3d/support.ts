/** Can this device draw 3D? Checked once, without loading Three.js. */
let can3d: boolean | null = null;
export function canUse3D(): boolean {
  if (can3d != null) return can3d;
  try { const c = document.createElement("canvas"); can3d = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { can3d = false; }
  return can3d;
}
