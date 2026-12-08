// In-round "coach": starts combinations in order and times the moves.
// Updated with real dt; when paused, update isn't called, so everything freezes.
import { splitCombo } from './program.js';

/**
 * Events: {type:'combo', code, moves, index}, {type:'moveStart', code, i}, {type:'moveEnd', code, i}, {type:'comboEnd', code, moves}
 */
export class Coach {
  /**
   * @param {{moveDuration:(code:string)=>number, callLead?:number, moveGap?:number}} opts
   *   moveDuration: move duration with the speed setting applied (s)
   */
  constructor(opts) {
    this.moveDuration = opts.moveDuration;
    this.callLead = opts.callLead ?? 0.9; // delay between the voice command and the first move
    this.moveGap = opts.moveGap ?? 0.05; // very short breath between moves
    this.stop();
  }

  stop() {
    this.plan = null;
    this.state = 'idle';
    this.timer = 0;
    this.seqIndex = 0;
    this.combo = null;
    this.moveIdx = -1;
    this.moveT = 0;
    this.comboCount = 0;
    this.elapsed = 0; // time since round start (for slot calculation)
  }

  /**
   * @param {{sequence:string[], gap:number, blockSec?:number}} plan
   *   gap: pause between combinations (s)
   *   blockSec: if given, the round is split into slots; sequence[i] repeats in slot i (tutorial set).
   *   otherwise the sequence plays in order (cyclically) (mixed round).
   * @param {{firstDelay?:number}} opts
   */
  start(plan, opts = {}) {
    this.stop();
    this.plan = plan;
    this.state = 'gap';
    this.timer = opts.firstDelay ?? 0.6;
  }

  /** Total duration of a combination (call + moves) */
  comboDuration(code) {
    const parts = splitCombo(code);
    return this.callLead + parts.reduce((s, c) => s + this.moveDuration(c) + this.moveGap, 0);
  }

  peekNext() {
    if (!this.plan || !this.plan.sequence.length) return null;
    const seq = this.plan.sequence;
    if (this.plan.blockSec) return seq[Math.min(seq.length - 1, Math.floor(this.elapsed / this.plan.blockSec + 1e-9))];
    return seq[this.seqIndex % seq.length];
  }

  /**
   * @param {number} dt seconds
   * @param {number} remaining time left in the round (s); a new combination is not started if it doesn't fit
   */
  update(dt, remaining = Infinity) {
    const events = [];
    if (!this.plan) return events;
    let budget = dt;
    let guard = 0;
    const startElapsed = this.elapsed;
    this.elapsed += dt;
    while (budget > 0 && guard++ < 64) {
      if (this.state === 'gap') {
        if (this.timer > budget) { this.timer -= budget; break; }
        budget -= this.timer;
        // selection uses the moment the pause ended (so the slot is right even with a large dt)
        const now = this.elapsed;
        this.elapsed = startElapsed + (dt - budget);
        const next = this.peekNext();
        this.elapsed = now;
        if (!next || this.comboDuration(next) > remaining - (dt - budget)) {
          // doesn't fit: wait in guard until the round ends
          this.state = 'hold';
          break;
        }
        this.combo = { code: next, moves: splitCombo(next), index: this.seqIndex };
        this.seqIndex++;
        this.state = 'call';
        this.timer = this.callLead;
        this.moveIdx = -1;
        events.push({ type: 'combo', code: next, moves: this.combo.moves, index: this.combo.index });
      } else if (this.state === 'call') {
        if (this.timer > budget) { this.timer -= budget; break; }
        budget -= this.timer;
        this._beginMove(0, events);
      } else if (this.state === 'move') {
        const code = this.combo.moves[this.moveIdx];
        const d = this.moveDuration(code);
        const left = (1 - this.moveT) * d;
        if (left > budget) { this.moveT += budget / d; break; }
        budget -= left;
        this.moveT = 1;
        events.push({ type: 'moveEnd', code, i: this.moveIdx });
        this.state = 'between';
        this.timer = this.moveGap;
      } else if (this.state === 'between') {
        if (this.timer > budget) { this.timer -= budget; break; }
        budget -= this.timer;
        if (this.moveIdx + 1 < this.combo.moves.length) {
          this._beginMove(this.moveIdx + 1, events);
        } else {
          this.comboCount++;
          events.push({ type: 'comboEnd', code: this.combo.code, moves: this.combo.moves });
          this.state = 'gap';
          this.timer = this.plan.gap;
          this.moveIdx = this.combo.moves.length; // all done
        }
      } else {
        break; // idle / hold
      }
    }
    return events;
  }

  _beginMove(i, events) {
    this.state = 'move';
    this.moveIdx = i;
    this.moveT = 0;
    events.push({ type: 'moveStart', code: this.combo.moves[i], i });
  }

  /** Current state for the animation */
  current() {
    return {
      state: this.state,
      combo: this.combo,
      moveIdx: this.moveIdx,
      moveCode: this.state === 'move' ? this.combo.moves[this.moveIdx] : null,
      moveT: this.state === 'move' ? this.moveT : 0,
    };
  }
}
