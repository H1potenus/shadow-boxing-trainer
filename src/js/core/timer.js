// Phase-based timer engine. Time is computed from the real time given (ms), not from frame counts.
// It doesn't depend on the DOM; time is passed in (performance.now() or a fake clock in tests).

/**
 * @typedef {{kind:'prep'|'round'|'rest', duration:number, round?:number}} Phase  duration in seconds
 * Events:
 *  {type:'phaseStart', index, phase}
 *  {type:'phaseEnd', index, phase, skipped:boolean}
 *  {type:'second', index, phase, remaining}   when the remaining whole second changes (ceil)
 *  {type:'done'}
 */
export class TimerEngine {
  /** @param {Phase[]} phases */
  constructor(phases) {
    this.phases = phases;
    this.reset();
  }

  reset() {
    this.index = 0;
    this.accumulated = 0; // ms elapsed in the active phase before the last start
    this.startedAt = 0;
    this.running = false;
    this.started = false; // started at least once?
    this.finished = this.phases.length === 0;
    this.activeBase = 0; // sum of completed running intervals (excluding pauses)
    this.runSince = 0;
    this._lastSecond = this.phases.length ? Math.ceil(this.phases[0].duration) : 0;
  }

  get phase() {
    return this.phases[Math.min(this.index, this.phases.length - 1)];
  }

  /** ms elapsed in the active phase */
  elapsed(now) {
    return this.accumulated + (this.running ? now - this.startedAt : 0);
  }

  remaining(now) {
    if (this.finished) return 0;
    return Math.max(0, this.phase.duration * 1000 - this.elapsed(now));
  }

  progress(now) {
    if (this.finished) return 1;
    const d = this.phase.duration * 1000;
    return d > 0 ? Math.min(1, this.elapsed(now) / d) : 1;
  }

  totalActiveMs(now) {
    return this.activeBase + (this.running ? now - this.runSince : 0);
  }

  /** @returns {object[]} events */
  start(now) {
    if (this.running || this.finished) return [];
    const events = [];
    if (!this.started) {
      this.started = true;
      events.push({ type: 'phaseStart', index: this.index, phase: this.phase });
    }
    this.running = true;
    this.startedAt = now;
    this.runSince = now;
    return events.concat(this.tick(now));
  }

  pause(now) {
    if (!this.running) return [];
    const events = this.tick(now);
    if (!this.running) return events;
    this.accumulated += now - this.startedAt;
    this.activeBase += now - this.runSince;
    this.running = false;
    return events;
  }

  toggle(now) {
    return this.running ? this.pause(now) : this.start(now);
  }

  /** Advances expired phases; handles several phases correctly even if frames were skipped. */
  tick(now) {
    const events = [];
    if (!this.running || this.finished) return events;
    for (;;) {
      const ph = this.phase;
      const durMs = ph.duration * 1000;
      const el = this.elapsed(now);
      const remSec = Math.max(0, Math.ceil((durMs - el) / 1000 - 1e-9));
      if (remSec < this._lastSecond) {
        // a separate event for every skipped second (e.g. while the window was asleep)
        for (let s = this._lastSecond - 1; s >= remSec; s--) {
          if (s > 0) events.push({ type: 'second', index: this.index, phase: ph, remaining: s });
        }
        this._lastSecond = remSec;
      }
      if (el < durMs) break;
      const overflow = el - durMs; // ms elapsed since the phase ended
      events.push({ type: 'phaseEnd', index: this.index, phase: ph, skipped: false });
      if (this.index + 1 >= this.phases.length) {
        this.finished = true;
        this.running = false;
        this.accumulated = 0;
        this.activeBase += now - overflow - this.runSince;
        events.push({ type: 'done' });
        break;
      }
      this.index += 1;
      this.accumulated = overflow;
      this.startedAt = now;
      this._lastSecond = Math.ceil(this.phase.duration);
      events.push({ type: 'phaseStart', index: this.index, phase: this.phase });
    }
    return events;
  }

  /** Ends the active phase immediately and moves to the next one. */
  skip(now) {
    if (this.finished) return [];
    const events = [];
    if (!this.started) {
      this.started = true;
      events.push({ type: 'phaseStart', index: this.index, phase: this.phase });
    }
    events.push({ type: 'phaseEnd', index: this.index, phase: this.phase, skipped: true });
    if (this.index + 1 >= this.phases.length) {
      if (this.running) this.activeBase += now - this.runSince;
      this.finished = true;
      this.running = false;
      events.push({ type: 'done' });
      return events;
    }
    this.index += 1;
    this.accumulated = 0;
    this.startedAt = now;
    this._lastSecond = Math.ceil(this.phase.duration);
    events.push({ type: 'phaseStart', index: this.index, phase: this.phase });
    return events;
  }

  /** Jumps to a given phase (round picked from the Program list). Running state is kept. */
  jumpTo(index, now) {
    if (index < 0 || index >= this.phases.length) return [];
    const events = [];
    if (this.started && !this.finished) {
      events.push({ type: 'phaseEnd', index: this.index, phase: this.phase, skipped: true });
    }
    this.started = true;
    this.finished = false;
    this.index = index;
    this.accumulated = 0;
    this.startedAt = now;
    this._lastSecond = Math.ceil(this.phase.duration);
    events.push({ type: 'phaseStart', index: this.index, phase: this.phase });
    return events;
  }
}

/** Builds the phase list from settings: [Get ready, R1, Rest, R2, ..., Rn] */
export function buildPhases({ rounds, roundSec, restSec, prepSec }) {
  const phases = [];
  if (prepSec > 0) phases.push({ kind: 'prep', duration: prepSec });
  for (let r = 1; r <= rounds; r++) {
    phases.push({ kind: 'round', duration: roundSec, round: r });
    if (r < rounds && restSec > 0) phases.push({ kind: 'rest', duration: restSec, round: r, next: r + 1 });
  }
  return phases;
}
