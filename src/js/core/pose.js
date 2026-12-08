// Data-driven pose system: expands keyframes, samples them and turns them into a 3D skeleton.
// There is no move-specific code; everything comes from moves.json.
import { v3, fromArr, add, sub, scale, rotX, rotY, rotZ, DEG, lerpN, norm } from './vec.js';
import { solveTwoBone } from './ik.js';

/** Skeleton dimensions (m) */
export const RIG = {
  hipHeight: 0.93,
  hipHalf: 0.1,
  spine: 0.5,
  neck: 0.235,
  shoulderHalf: 0.19,
  upperArm: 0.3,
  foreArm: 0.29, // from elbow to glove center
  thigh: 0.46,
  shin: 0.45,
  ankleH: 0.08,
  footFwd: 0.17,
  footBack: 0.06,
  headR: 0.11,
  frontFoot: [-0.1, 0.28], // [x, z] front (left) foot
  rearFoot: [0.16, -0.26], // rear (right) foot
};

const VEC_KEYS = ['root', 'lHand', 'rHand', 'lPole', 'rPole', 'lFoot', 'rFoot'];
const NUM_KEYS = ['hipYaw', 'twist', 'lean', 'pitch', 'pivot', 'lShrug', 'rShrug'];
export const PARAM_KEYS = [...VEC_KEYS, ...NUM_KEYS];

export const EASE = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};

export const clonePose = (p) => {
  const o = {};
  for (const k of VEC_KEYS) o[k] = p[k].slice();
  for (const k of NUM_KEYS) o[k] = p[k];
  return o;
};

/** Fills parameters a keyframe doesn't specify from the guard pose. */
export function fillPose(partial, guard) {
  const o = clonePose(guard);
  for (const k of PARAM_KEYS) {
    if (partial[k] === undefined) continue;
    o[k] = Array.isArray(partial[k]) ? partial[k].slice() : partial[k];
  }
  return o;
}

function addPose(pose, delta) {
  for (const k of PARAM_KEYS) {
    if (delta[k] === undefined) continue;
    if (Array.isArray(delta[k])) pose[k] = pose[k].map((v, i) => v + (delta[k][i] || 0));
    else pose[k] += delta[k];
  }
}

export function lerpPose(a, b, t) {
  const o = {};
  for (const k of VEC_KEYS) o[k] = a[k].map((v, i) => v + (b[k][i] - v) * t);
  for (const k of NUM_KEYS) o[k] = a[k] + (b[k] - a[k]) * t;
  return o;
}

/**
 * Resolves raw moves.json: completes derived moves (derive) and expands keys into full poses.
 * @returns {{guard, moves: Record<string, ResolvedMove>}}
 */
export function resolveMoves(raw) {
  const guard = fillPose(raw.guard, {
    root: [0, 0, 0], lHand: [0, 0, 0], rHand: [0, 0, 0], lPole: [0, -1, 0], rPole: [0, -1, 0],
    lFoot: [0, 0, 0, 0, 0], rFoot: [0, 0, 0, 0, 0],
    hipYaw: 0, twist: 0, lean: 0, pitch: 0, pivot: 0, lShrug: 0, rShrug: 0,
  });
  const moves = {};
  const resolve = (code, stack = []) => {
    if (moves[code]) return moves[code];
    const def = raw.moves[code];
    if (!def) throw new Error(`Move not found: ${code}`);
    if (stack.includes(code)) throw new Error(`Circular derive: ${code}`);
    let m;
    if (def.derive) {
      const base = resolve(def.derive, [...stack, code]);
      m = { ...base, ...def, code, keys: null };
      // copy the base move's keys and apply the additions, except for the guard poses at the ends
      m.keys = base.keys.map((k, i) => {
        const nk = { ...k, pose: clonePose(k.pose) };
        const isEnd = i === 0 || i === base.keys.length - 1;
        if (!isEnd) addPose(nk.pose, def.add || {});
        return nk;
      });
    } else {
      m = { ...def, code, keys: expandKeys(def, guard) };
    }
    m.dur = def.dur ?? m.dur;
    moves[code] = m;
    return m;
  };
  for (const code of Object.keys(raw.moves)) resolve(code);
  return { guard, moves };
}

/** Turns keys into a [t=0 guard, ..., t=1 guard] array; with retrace, builds the return path by reversing. */
export function expandKeys(def, guard) {
  const keys = [{ t: 0, ease: 'linear', pose: clonePose(guard) }];
  for (const k of def.keys) {
    keys.push({ t: k.t, ease: k.ease || 'inOutSine', hit: k.hit || null, pose: k.pose === 'guard' ? clonePose(guard) : fillPose(k, guard) });
  }
  if (def.retrace) {
    const approach = keys.slice(); // 0..peak
    const peakT = approach[approach.length - 1].t;
    const hold = def.hold || 0;
    const backStart = Math.min(0.98, peakT + hold);
    if (hold > 0) keys.push({ t: backStart, ease: 'linear', pose: clonePose(approach[approach.length - 1].pose) });
    const rest = 1 - backStart;
    for (let i = approach.length - 2; i >= 0; i--) {
      const src = approach[i];
      const t = backStart + ((peakT - src.t) / peakT) * rest;
      keys.push({ t, ease: 'inOutSine', pose: clonePose(src.pose) });
    }
  } else if (keys[keys.length - 1].t < 1) {
    keys.push({ t: 1, ease: 'inOutSine', pose: clonePose(guard) });
  }
  return keys;
}

/** Samples the move at time t (0..1). */
export function sampleMove(move, t) {
  const keys = move.keys;
  if (t <= 0) return clonePose(keys[0].pose);
  if (t >= 1) return clonePose(keys[keys.length - 1].pose);
  let i = 1;
  while (i < keys.length - 1 && keys[i].t < t) i++;
  const a = keys[i - 1], b = keys[i];
  const span = b.t - a.t;
  const u = span > 1e-9 ? (t - a.t) / span : 1;
  const e = (EASE[b.ease] || EASE.inOutSine)(Math.min(1, Math.max(0, u)));
  return lerpPose(a.pose, b.pose, e);
}

/** Returns the hit keys passed in the interval (t0, t1]. */
export function hitsBetween(move, t0, t1) {
  const out = [];
  for (const k of move.keys) if (k.hit && k.t > t0 && k.t <= t1) out.push(k.hit);
  return out;
}

/**
 * Computes 3D joint positions from pose parameters.
 * @param pose parameter set
 * @param {{baseZ?:number, bounce?:number}} opts  baseZ: forward offset accumulated by steps, bounce: idle bounce (m)
 */
export function computeSkeleton(pose, opts = {}) {
  const baseZ = opts.baseZ || 0;
  const bounce = opts.bounce || 0;
  const R = RIG;
  const hipYaw = pose.hipYaw * DEG;
  const chestYaw = (pose.hipYaw + pose.twist) * DEG;
  const lean = pose.lean * DEG;
  const pitch = pose.pitch * DEG;
  const tilt = (v) => rotZ(rotX(v, pitch), lean);

  const root = v3(pose.root[0] + 0.03, R.hipHeight + pose.root[1] + bounce, pose.root[2] + baseZ);
  const chest = add(root, tilt(v3(0, R.spine, 0)));
  const head = add(chest, add(tilt(v3(0, R.neck, 0)), v3(0, 0, 0.025)));
  const shoulderOff = (side) => tilt(rotY(v3(side * R.shoulderHalf, 0, 0), chestYaw));
  const lSh = add(add(chest, shoulderOff(-1)), v3(0, pose.lShrug - 0.02, 0));
  const rSh = add(add(chest, shoulderOff(1)), v3(0, pose.rShrug - 0.02, 0));
  const lHip = add(root, rotY(v3(-R.hipHalf, 0, 0), hipYaw));
  const rHip = add(root, rotY(v3(R.hipHalf, 0, 0), hipYaw));

  const lArm = solveTwoBone(lSh, add(head, fromArr(pose.lHand)), R.upperArm, R.foreArm, fromArr(pose.lPole));
  const rArm = solveTwoBone(rSh, add(head, fromArr(pose.rHand)), R.upperArm, R.foreArm, fromArr(pose.rPole));

  const foot = (base, f, hip) => {
    const [dx, dz, yawDeg, heel, lift] = f;
    const pos = v3(base[0] + dx, 0, base[1] + dz + baseZ + (opts.footBounce ? 0 : 0));
    const dir = rotY(v3(0, 0, 1), yawDeg * DEG);
    const toe = add(pos, add(scale(dir, R.footFwd), v3(0, lift, 0)));
    const ankle = add(pos, v3(0, R.ankleH + lift + heel * 0.85 + bounce * 0.6, 0));
    const heelP = add(add(pos, scale(dir, -R.footBack)), v3(0, lift + heel, 0));
    const knee = solveTwoBone(hip, ankle, R.thigh, R.shin, norm(add(dir, v3(0, 0.1, 0.4))));
    return { toe, ankle, heel: heelP, knee: knee.mid, ankleIK: knee.end, kneeAngle: knee.angle, yaw: yawDeg };
  };
  const lLeg = foot(R.frontFoot, pose.lFoot, lHip);
  const rLeg = foot(R.rearFoot, pose.rFoot, rHip);

  const sk = {
    root, chest, head, lSh, rSh, lHip, rHip,
    lEl: lArm.mid, lHand: lArm.end, rEl: rArm.mid, rHand: rArm.end,
    lKnee: lLeg.knee, lAnkle: lLeg.ankleIK, lToe: lLeg.toe, lHeel: lLeg.heel,
    rKnee: rLeg.knee, rAnkle: rLeg.ankleIK, rToe: rLeg.toe, rHeel: rLeg.heel,
  };
  // Pivot: the whole body turns around the front foot (world Y axis)
  const piv = pose.pivot * DEG;
  if (Math.abs(piv) > 1e-6) {
    // the pivot point is the ball of the front foot: the toes stay in place
    const c = v3(sk.lToe.x, 0, sk.lToe.z);
    for (const k of Object.keys(sk)) sk[k] = add(c, rotY(sub(sk[k], c), piv));
  }
  sk.angles = {
    lElbow: lArm.angle, rElbow: rArm.angle, lKnee: lLeg.kneeAngle, rKnee: rLeg.kneeAngle,
    hipYaw: pose.hipYaw + pose.pivot, chestYaw: pose.hipYaw + pose.twist + pose.pivot,
  };
  sk.eye = add(sk.head, v3(0, 0.025, 0.07));
  sk.cam = { yaw: piv, roll: lean * 0.85, pitch: pitch * 0.35 };
  sk.travel = baseZ + (pose.lFoot[1] + pose.rFoot[1]) / 2;
  return sk;
}
