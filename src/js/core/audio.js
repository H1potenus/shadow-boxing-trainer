// Bell, "clack clack" warning and countdown beep synthesized with WebAudio. No sound files needed.

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.8;
    this.enabled = true;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  /** Boxing bell: n strikes */
  bell(n = 1) {
    if (!this.enabled || !this.ensure()) return;
    const t0 = this.ctx.currentTime + 0.02;
    for (let i = 0; i < n; i++) this._strike(t0 + i * 0.42, i === n - 1 ? 2.4 : 0.9);
  }

  _strike(t, decay) {
    const ctx = this.ctx;
    // inharmonic partials of a metal bell
    const base = 742;
    const partials = [
      [1, 0.55], [2.32, 0.3], [2.98, 0.18], [4.08, 0.12], [5.43, 0.08], [6.8, 0.05],
    ];
    for (const [mult, amp] of partials) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = base * mult;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp * 0.5, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay / Math.sqrt(mult));
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + decay + 0.1);
    }
    // the "click" of the strike
    this._noise(t, 0.02, 3200, 0.35);
  }

  /** Last 10 seconds of a round: wooden "clack clack" */
  clack() {
    if (!this.enabled || !this.ensure()) return;
    const t = this.ctx.currentTime + 0.02;
    this._wood(t);
    this._wood(t + 0.17);
  }

  _wood(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1250, t);
    o.frequency.exponentialRampToValueAtTime(820, t + 0.05);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.1);
    this._noise(t, 0.03, 2200, 0.5);
  }

  _noise(t, dur, freq, amp) {
    const ctx = this.ctx;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 2.5;
    const g = ctx.createGain();
    g.gain.value = amp;
    src.connect(bp).connect(g).connect(this.master);
    src.start(t);
  }

  /** Countdown beep; the last beep (high) is higher pitched */
  beep(high = false) {
    if (!this.enabled || !this.ensure()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.01;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = high ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.45, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.2);
  }
}
