// Training screen: wires timer + coach + animation + UI. Independent of the module;
// module data (moves/combos/program) is passed in.
import { TimerEngine, buildPhases } from '../core/timer.js';
import { Coach } from '../core/coach.js';
import { buildProgram, makeRng, splitCombo } from '../core/program.js';
import { resolveMoves } from '../core/pose.js';
import { Animator } from '../core/animator.js';
import { drawFPV } from '../render/fpv.js';
import { drawSide } from '../render/side.js';
import { fitCanvas } from '../render/draw.js';

const $ = (id) => document.getElementById(id);
const fmtClock = (ms) => {
  const s = Math.ceil(ms / 1000 - 1e-6);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const fmtDuration = (ms) => {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

export class Training {
  /**
   * @param app  {settings, sound, speech, native, palette()}
   * @param mod  registry entry
   * @param data {moves, combos, program}
   */
  constructor(app, mod, data) {
    this.app = app;
    this.mod = mod;
    this.data = data;
    this.resolved = resolveMoves(data.moves);
    this.moves = this.resolved.moves;
    this.animator = new Animator(this.resolved);
    this.coach = new Coach({ moveDuration: (c) => this.moves[c].dur / this.app.settings.speed });
    this.els = {
      clock: $('clock'), phase: $('phaseLabel'), bar: $('progressBar'), dots: $('roundDots'),
      chips: $('chips'), comboLabel: $('comboLabel'), tip: $('tip'), play: $('playBtn'),
      programList: $('programList'), stage: $('stage'), fpv: $('fpvCanvas'), side: $('sideCanvas'),
      summary: $('summary'), summaryStats: $('summaryStats'),
    };
    this.lastStep = performance.now();
    this.dirty = true;
    this.pendingRebuild = false;
    this.rebuild();
  }

  // ---------- setup ----------
  rebuild() {
    const s = this.app.settings;
    this.program = buildProgram(s, this.data, makeRng(Date.now()));
    this.phases = buildPhases(s);
    this.engine = new TimerEngine(this.phases);
    this.stats = { rounds: new Set(), combos: 0, punches: 0 };
    this.coach.stop();
    this.animator.reset();
    this.animator.stance = s.stance;
    this.preview = false;
    this.pendingRebuild = false;
    this.app.native?.keepAwake(false);
    this.closeSummary();
    this.renderProgramList();
    this.enterPhase(this.engine.phase, false);
    this.updateHud(performance.now());
    this.dirty = true;
  }

  roundInfo(r) {
    return this.program[r - 1];
  }

  planFor(r, previewMode) {
    const info = this.roundInfo(r);
    const gap = this.app.settings.comboGap * (info.gapScale || 1);
    return {
      sequence: info.sequence,
      gap: previewMode ? Math.max(1.2, gap * 0.6) : gap,
      blockSec: previewMode ? undefined : info.blockSec,
    };
  }

  /** Sets up the coach and the preview at the start of a phase. */
  enterPhase(phase, running = true) {
    if (!phase) return;
    this.app.speech.cancel();
    if (phase.kind === 'round') {
      this.preview = false;
      this.lastSpoken = null; // the first combination is announced once at round start
      this.coach.start(this.planFor(phase.round, false), { firstDelay: 1.0 });
      this.showComboFor(phase.round, false);
    } else {
      const next = phase.kind === 'prep' ? 1 : phase.next;
      this.preview = true;
      this.previewRound = next;
      this.previewSpoken = false; // during get-ready/rest the next combination is announced once
      if (next && this.roundInfo(next)) {
        // during rest/get-ready, slowly show the next round's first combination
        this.coach.start({ sequence: [this.roundInfo(next).sequence[0]], gap: 1.4 }, { firstDelay: running ? 1.5 : 0.8 });
        this.showComboFor(next, true);
      } else {
        this.coach.stop();
      }
    }
    this.renderProgramList();
  }

  // ---------- controls ----------
  toggle() {
    const now = performance.now();
    this.app.sound.ensure();
    if (this.engine.finished) { this.rebuild(); }
    const wasStarted = this.engine.started;
    const events = this.engine.toggle(now);
    if (!wasStarted && this.engine.started) {
      // first start: swallow the first phase event before handling phase start (enterPhase is already set up)
      const first = events.findIndex((e) => e.type === 'phaseStart');
      if (first >= 0 && events[first].phase.kind === 'round') {
        this.app.sound.bell(1);
      }
      if (first >= 0) events.splice(first, 1);
      if (this.engine.phase.kind === 'round') this.enterPhase(this.engine.phase);
    }
    this.lastStep = now;
    this.handleEngine(events);
    this.app.native?.keepAwake(this.engine.running);
    if (!this.engine.running) this.app.speech.cancel();
    this.updateHud(now);
    this.dirty = true;
  }

  pause() {
    if (this.engine.running) this.toggle();
  }

  skip() {
    const now = performance.now();
    this.handleEngine(this.engine.skip(now));
    this.updateHud(now);
    this.dirty = true;
  }

  reset() {
    this.rebuild();
  }

  jumpToRound(r) {
    const idx = this.phases.findIndex((p) => p.kind === 'round' && p.round === r);
    if (idx < 0) return;
    const now = performance.now();
    this.handleEngine(this.engine.jumpTo(idx, now));
    this.lastStep = now;
    this.updateHud(now);
    this.dirty = true;
  }

  // ---------- loop ----------
  /** Logic step: called from both requestAnimationFrame and the background timer. */
  step() {
    const now = performance.now();
    let dt = (now - this.lastStep) / 1000;
    this.lastStep = now;
    if (!this.engine.running) return;
    this.handleEngine(this.engine.tick(now));
    if (!this.engine.running) return;
    dt = Math.min(dt, 0.25);
    const ph = this.engine.phase;
    const remaining = this.engine.remaining(now) / 1000;
    const evs = this.coach.update(dt * (this.preview ? 0.8 : 1), ph.kind === 'round' ? remaining : Infinity);
    this.handleCoach(evs);
    this.animator.update(dt * (this.preview ? 0.8 : 1), this.coach.current(), { active: true, speed: this.app.settings.speed });
    this.dirty = true;
  }

  handleEngine(events) {
    const snd = this.app.sound;
    for (const e of events) {
      if (e.type === 'phaseStart') {
        if (e.phase.kind === 'round') snd.bell(1);
        this.enterPhase(e.phase, this.engine.running);
      } else if (e.type === 'phaseEnd') {
        if (e.phase.kind === 'round') {
          if (!e.skipped) {
            this.stats.rounds.add(e.phase.round);
            snd.bell(3);
          }
          this.coach.stop();
          this.app.speech.cancel();
        }
      } else if (e.type === 'second') {
        if (e.phase.kind === 'round' && e.remaining === 10) snd.clack();
        if (e.phase.kind !== 'round' && e.remaining <= 3) snd.beep(false);
      } else if (e.type === 'done') {
        this.app.native?.keepAwake(false);
        this.coach.stop();
        this.showSummary();
      }
    }
  }

  handleCoach(events) {
    for (const e of events) {
      if (e.type === 'combo') {
        // Voice command not on every repetition: once in preview, and once per combination change in a round.
        const say = this.preview ? !this.previewSpoken : e.code !== this.lastSpoken;
        if (say) {
          this.app.speech.sayCombo(e.moves, this.moves);
          if (this.preview) this.previewSpoken = true;
          else this.lastSpoken = e.code;
        }
        const ph = this.engine.phase;
        if (!this.preview && ph.kind === 'round') this.setComboLabel(ph.round, false, e.code);
        this.renderChips(e.moves, 0, this.preview);
      } else if (e.type === 'moveStart') {
        this.markChips(e.i, false);
      } else if (e.type === 'moveEnd') {
        this.animator.commitTravel(e.code);
        this.markChips(e.i + 1, false, e.i);
      } else if (e.type === 'comboEnd') {
        if (!this.preview) {
          this.stats.combos += 1;
          this.stats.punches += e.moves.filter((c) => this.moves[c]?.type === 'punch').length;
        }
      }
    }
  }

  // ---------- UI ----------
  showComboFor(r, previewMode) {
    const info = this.roundInfo(r);
    if (!info) return;
    const code = info.sequence[0];
    this.setComboLabel(r, previewMode, code);
    this.els.tip.textContent = info.tip || '';
    this.renderChips(splitCombo(code), -1, previewMode);
  }

  setComboLabel(r, previewMode, code) {
    const info = this.roundInfo(r);
    if (!info) return;
    let kind;
    if (info.kind === 'mix') kind = info.label;
    else {
      const i = Math.max(0, info.sequence.indexOf(code));
      kind = `<b>${info.title}</b> · ${i + 1}/${info.sequence.length}`;
    }
    this.els.comboLabel.innerHTML = previewMode
      ? `Up next: <b>Round ${r}</b> · ${kind} — preview`
      : `Round ${r} · ${kind}`;
  }

  renderChips(codes, nextIdx, previewMode) {
    const box = this.els.chips;
    box.classList.toggle('preview', !!previewMode && this.preview);
    box.innerHTML = '';
    const sp = this.app.settings.stance === 'southpaw';
    codes.forEach((c) => {
      const m = this.moves[c];
      const chip = document.createElement('div');
      chip.className = `chip ${m?.side || 'def'}`;
      const code = document.createElement('span');
      code.className = 'code';
      code.textContent = c;
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = m ? (sp && m.nameSP ? m.nameSP : m.name) : c;
      chip.title = m ? `${c} · ${name.textContent} (${sp && m.detailSP ? m.detailSP : m.detail})` : c;
      chip.append(code, name);
      box.appendChild(chip);
    });
    this.markChips(nextIdx, previewMode);
  }

  /** nextIdx: the next/current move is highlighted; earlier ones fade */
  markChips(nextIdx) {
    const chips = this.els.chips.children;
    for (let i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('done', nextIdx >= 0 && i < nextIdx);
      chips[i].classList.toggle('next', i === nextIdx);
    }
  }

  renderProgramList() {
    const list = this.els.programList;
    list.innerHTML = '';
    const cur = this.engine?.phase;
    for (const info of this.program) {
      const li = document.createElement('li');
      if (cur && cur.kind === 'round' && cur.round === info.round && this.engine.started) li.classList.add('current');
      if (this.stats?.rounds.has(info.round)) li.classList.add('done');
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `<span class="rn">${info.round}</span><span class="rc"></span><span class="rk"></span><span class="rt"></span>`;
      b.querySelector('.rc').textContent = info.kind === 'mix' ? info.label : info.title;
      b.querySelector('.rk').textContent = info.kind === 'mix' ? '' : info.sequence.join('   ·   ');
      b.querySelector('.rt').textContent = info.kind === 'mix' ? `Random · pause ×${info.gapScale.toFixed(2)}` : info.tip;
      b.addEventListener('click', () => {
        this.jumpToRound(info.round);
        this.app.closeDrawers();
      });
      li.appendChild(b);
      list.appendChild(li);
    }
    this.renderDots();
  }

  renderDots() {
    const box = this.els.dots;
    const n = this.program.length;
    if (box.children.length !== n) {
      box.innerHTML = '';
      for (let r = 1; r <= n; r++) {
        const d = document.createElement('button');
        d.className = 'dot';
        d.type = 'button';
        d.title = `Round ${r}`;
        d.addEventListener('click', () => this.jumpToRound(r));
        box.appendChild(d);
      }
    }
    const ph = this.engine?.phase;
    [...box.children].forEach((d, i) => {
      const r = i + 1;
      d.classList.toggle('done', this.stats?.rounds.has(r));
      d.classList.toggle('current', !!ph && ph.kind === 'round' && ph.round === r && this.engine.started);
      d.classList.toggle('next', !!ph && ph.kind !== 'round' && (ph.next === r || (ph.kind === 'prep' && r === 1)));
    });
  }

  updateHud(now) {
    const e = this.engine;
    const ph = e.phase;
    const remaining = e.remaining(now);
    const total = this.program.length;
    let label = 'Ready';
    if (e.finished) label = 'Finished';
    else if (ph.kind === 'prep') label = 'Get ready';
    else if (ph.kind === 'round') label = `Round ${ph.round}/${total}`;
    else label = 'Rest';
    if (!e.running && e.started && !e.finished) label += ' · paused';
    this.els.phase.textContent = label;
    this.els.phase.dataset.kind = ph.kind;
    this.els.clock.textContent = fmtClock(e.finished ? 0 : remaining);
    this.els.clock.classList.toggle('warn', ph.kind === 'round' && remaining <= 10000 && !e.finished);
    this.els.bar.style.width = `${(e.progress(now) * 100).toFixed(2)}%`;
    this.els.bar.dataset.kind = ph.kind;
    this.els.play.textContent = e.running ? '❚❚ Pause' : e.started && !e.finished ? '▶ Resume' : '▶ Start';
    this.renderDots();
  }

  showSummary() {
    const now = performance.now();
    const st = [
      [fmtDuration(this.engine.totalActiveMs(now)), 'Total time'],
      [`${this.stats.rounds.size}/${this.program.length}`, 'Rounds completed'],
      [this.stats.combos, 'Total combinations'],
      [`~${this.stats.punches}`, 'Estimated punches'],
    ];
    this.els.summaryStats.innerHTML = '';
    for (const [v, k] of st) {
      const d = document.createElement('div');
      d.className = 'stat';
      d.innerHTML = '<div class="v"></div><div class="k"></div>';
      d.querySelector('.v').textContent = v;
      d.querySelector('.k').textContent = k;
      this.els.summaryStats.appendChild(d);
    }
    this.els.summary.classList.add('open');
  }

  closeSummary() {
    this.els.summary.classList.remove('open');
  }

  /** Settings that can be applied live when changed */
  applySettings(key) {
    const s = this.app.settings;
    if (key === 'stance') {
      this.animator.stance = s.stance;
      const ph = this.engine.phase;
      if (ph) this.showComboFor(ph.kind === 'round' ? ph.round : ph.kind === 'prep' ? 1 : ph.next, this.preview);
    }
    if (key === 'comboGap' && this.coach.plan && !this.preview) {
      const ph = this.engine.phase;
      if (ph.kind === 'round') this.coach.plan.gap = this.planFor(ph.round, false).gap;
    }
    if (key === 'view') this.els.stage.dataset.view = s.view;
    this.dirty = true;
  }

  // ---------- drawing ----------
  render() {
    const now = performance.now();
    this.updateHud(now);
    if (!this.dirty) return;
    this.dirty = false;
    const s = this.app.settings;
    this.els.stage.dataset.view = s.view;
    const sk = this.animator.skeleton;
    const code = this.animator.activeCode;
    const m = code ? this.moves[code] : null;
    const scene = {
      palette: this.app.palette(),
      active: m ? { side: m.side, type: m.type, hand: m.hand } : null,
      hits: this.animator.hits,
      bag: this.animator.bag,
      travel: sk.travel,
      mirrored: s.stance === 'southpaw',
      pose: this.animator.pose,
      // during a punch the skeleton glows slightly yellow (strongest at the peak)
      glow: m && m.type === 'punch' ? Math.pow(Math.sin(Math.PI * Math.min(1, this.animator.activeT)), 0.8) : 0,
    };
    if (s.view !== 'side') {
      const { ctx, w, h } = fitCanvas(this.els.fpv);
      drawFPV(ctx, w, h, sk, scene);
    }
    if (s.view !== 'fpv') {
      const { ctx, w, h } = fitCanvas(this.els.side);
      drawSide(ctx, w, h, sk, scene);
    }
  }
}
