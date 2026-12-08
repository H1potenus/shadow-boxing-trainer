// Animation state: turns "which move, at which moment" into a pose, and keeps hit effects and
// the heavy bag swing. Time only advances via update(dt); pausing freezes everything.
import { sampleMove, hitsBetween, computeSkeleton, clonePose } from './pose.js';

export class Animator {
  /** @param {{guard, moves}} resolved output of resolveMoves() */
  constructor(resolved) {
    this.guard = resolved.guard;
    this.moves = resolved.moves;
    this.stance = 'orthodox';
    this.reset();
  }

  reset() {
    this.clock = 0;
    this.baseZ = 0;
    this.bounceAmp = 0;
    this.auto = null; // automatic return to position after a step
    this.prev = { key: null, t: 0 };
    this.hits = [];
    this.bag = { ax: 0, az: 0, vx: 0, vz: 0 };
    this.override = null; // fixed pose for debugging / screenshots
    this.activeCode = null;
    this.pose = clonePose(this.guard);
    this.skeleton = computeSkeleton(this.pose);
  }

  /** Mirror of direction-dependent moves in southpaw stance (the view is mirrored afterwards). */
  resolveCode(code) {
    const m = this.moves[code];
    if (!m) return null;
    return this.stance === 'southpaw' && m.mirrorCode ? m.mirrorCode : code;
  }

  /** When the coach finishes a move: step moves shift the stance permanently. */
  commitTravel(code) {
    const m = this.moves[this.resolveCode(code)];
    if (m && m.travel) this.baseZ += m.travel;
  }

  /**
   * @param {number} dt seconds
   * @param {{moveCode:string|null, moveT:number, state:string, combo?:{index:number}}} cur the coach's current state
   * @param {{active:boolean, speed:number}} opts active: a round/preview is running (idle bounce)
   */
  update(dt, cur, opts = { active: true, speed: 1 }) {
    this.clock += dt;
    let code = null;
    let t = 0;
    let key = null;
    if (this.override) {
      code = this.resolveCode(this.override.code);
      t = this.override.t;
      key = 'override';
    } else if (cur && cur.moveCode) {
      code = this.resolveCode(cur.moveCode);
      t = cur.moveT;
      key = `${cur.combo?.index}:${cur.moveIdx}:${code}`;
      this.auto = null;
    } else if (this.auto) {
      const m = this.moves[this.auto.code];
      this.auto.t += (dt * (opts.speed || 1)) / m.dur;
      if (this.auto.t >= 1) {
        this.baseZ += m.travel || 0;
        this.auto = null;
      } else {
        code = this.auto.code;
        t = this.auto.t;
        key = 'auto';
      }
    } else if (Math.abs(this.baseZ) > 0.01 && opts.active) {
      // if the combination ended with a step in/out, quietly return to position while waiting
      const back = Object.values(this.moves).find((m) => m.travel && Math.sign(m.travel) === -Math.sign(this.baseZ));
      if (back) this.auto = { code: back.code, t: 0 };
    }

    // hit moments
    if (code && !this.override) {
      const m = this.moves[code];
      const t0 = key === this.prev.key ? this.prev.t : -1e-6;
      for (const hit of hitsBetween(m, t0, t)) this._spawnHit(hit, m);
    }
    this.prev = { key, t };
    this.activeCode = code;
    this.activeT = code ? t : 0;

    // idle bounce amplitude: full while waiting, small while moving
    const target = opts.active ? (code ? 0.3 : 1) : 0;
    this.bounceAmp += (target - this.bounceAmp) * Math.min(1, dt * 5);
    const phase = this.clock * Math.PI * 2 * 1.75;
    const bounce = this.bounceAmp * (0.011 * Math.abs(Math.sin(phase / 2)) - 0.004);

    this._stepBag(dt);
    for (const h of this.hits) h.age += dt;
    this.hits = this.hits.filter((h) => h.age < 0.45);

    this.pose = code ? sampleMove(this.moves[code], t) : clonePose(this.guard);
    this.skeleton = computeSkeleton(this.pose, { baseZ: this.baseZ, bounce });
    return this.skeleton;
  }

  _spawnHit(hit, move) {
    // compute the glove position from the peak pose instead of waiting for the next skeleton
    const peak = move.keys.find((k) => k.hit === hit) || move.keys[1];
    const sk = computeSkeleton(peak.pose, { baseZ: this.baseZ });
    const pos = hit.hand === 'r' ? sk.rHand : sk.lHand;
    this.hits.push({ hand: hit.hand, pos, age: 0, body: !!move.body });
    const k = 0.55;
    this.bag.vx += (hit.push?.[0] || 0) * k;
    this.bag.vz += (hit.push?.[1] || 0) * k;
  }

  _stepBag(dt) {
    // damped pendulum (angles in radians)
    const w = 4.2, zeta = 0.22;
    const steps = Math.max(1, Math.ceil(dt / 0.01));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const b = this.bag;
      b.vx += (-w * w * b.ax - 2 * zeta * w * b.vx) * h;
      b.vz += (-w * w * b.az - 2 * zeta * w * b.vz) * h;
      b.ax += b.vx * h;
      b.az += b.vz * h;
    }
  }
}
