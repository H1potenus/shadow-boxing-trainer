// Analytic 2-bone IK (shoulder-elbow-wrist, hip-knee-ankle).
import { add, sub, scale, dot, len, norm, cross, v3, DEG, clamp } from './vec.js';

/**
 * @param {{x,y,z}} root   fixed root joint (shoulder / hip)
 * @param {{x,y,z}} target end-effector target (glove / ankle)
 * @param {number} l1      upper bone (upper arm / thigh)
 * @param {number} l2      lower bone (forearm / shin)
 * @param {{x,y,z}} pole   DIRECTION the middle joint should bend toward (elbow down, sideways, ...)
 * @returns {{mid, end, reached:boolean, angle:number}} angle = inner angle of the middle joint (180 = fully straight)
 */
export function solveTwoBone(root, target, l1, l2, pole) {
  const d = sub(target, root);
  const distance = len(d);
  const dir = distance > 1e-9 ? scale(d, 1 / distance) : v3(0, 0, 1);
  const minReach = Math.abs(l1 - l2) + 1e-4;
  const maxReach = l1 + l2 - 1e-6;
  const reach = clamp(distance, minReach, maxReach);

  // Law of cosines: angle at the root
  const cosA = clamp((l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach), -1, 1);
  const along = l1 * cosA;
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));

  // Make the pole direction perpendicular to the root→target axis
  let p = sub(pole, scale(dir, dot(pole, dir)));
  if (len(p) < 1e-6) {
    // if the pole is parallel to the axis, pick any perpendicular vector
    p = cross(dir, Math.abs(dir.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0));
  }
  p = norm(p);

  const mid = add(root, add(scale(dir, along), scale(p, h)));
  const end = add(root, scale(dir, reach));
  return { mid, end, reached: distance <= maxReach, angle: jointAngle(root, mid, end) };
}

/** Inner angle at point b (degrees). 180 = straight. */
export function jointAngle(a, b, c) {
  const u = sub(a, b), w = sub(c, b);
  const lu = len(u), lw = len(w);
  if (lu < 1e-9 || lw < 1e-9) return 180;
  return Math.acos(clamp(dot(u, w) / (lu * lw), -1, 1)) / DEG;
}
