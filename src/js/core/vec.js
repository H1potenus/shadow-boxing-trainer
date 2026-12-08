// Small 3D vector helpers. Coordinates: x = athlete's right, y = up, z = forward (toward the opponent). Unit: meters.
export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const fromArr = (a) => ({ x: a[0], y: a[1], z: a[2] });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const len = (a) => Math.hypot(a.x, a.y, a.z);
export const dist = (a, b) => len(sub(a, b));
export const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? scale(a, 1 / l) : v3(0, 0, 0);
};
export const lerp = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

export const DEG = Math.PI / 180;

/** Rotation around the Y axis. A positive angle turns forward (+z) toward the right (+x). */
export const rotY = (v, a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c };
};
/** X axis: a positive angle tilts up (+y) toward forward (+z) (leaning forward). */
export const rotX = (v, a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c };
};
/** Z axis: a positive angle tilts up (+y) toward the right (+x) (leaning right). */
export const rotZ = (v, a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return { x: v.x * c + v.y * s, y: -v.x * s + v.y * c, z: v.z };
};

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerpN = (a, b, t) => a + (b - a) * t;
