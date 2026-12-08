// App shell: home screen, screen switching, settings, keyboard, main loop.
import { MODULES, loadModuleData } from './modules/registry.js';
import { DEFAULTS, sanitizeSettings, migrateSettings, PROGRAM_KEYS } from './core/settings.js';
import { Sound } from './core/audio.js';
import { Speech } from './core/speech.js';
import { Training } from './ui/training.js';
import { buildSettingsForm } from './ui/settings-panel.js';

const $ = (id) => document.getElementById(id);

const PALETTES = {
  dark: {
    wall: '#141a22', floorFar: '#1a212b', floorNear: '#252e3b', grid: 'rgba(255,255,255,0.06)', horizon: 'rgba(255,255,255,0.16)',
    bag: '#454b56', chain: '#7d8696', skin: '#c68b62', skinSide: '#c68b62', body: '#c68b62', torso: '#33475f',
    shorts: '#1d2230', belt: '#e8ecf2', shoe: '#d9dde4', hair: '#2a1f1a', cuff: '#f2f4f7',
    lead: '#e5484d', rear: '#3b82f6', def: '#f2a31b', highlight: '#ffffff', panelInk: '#e8ecf2',
  },
  light: {
    wall: '#e8edf3', floorFar: '#d8dee6', floorNear: '#c9d1dc', grid: 'rgba(0,0,0,0.07)', horizon: 'rgba(0,0,0,0.2)',
    bag: '#4b525e', chain: '#7d8696', skin: '#c68b62', skinSide: '#c68b62', body: '#c68b62', torso: '#3d5a7a',
    shorts: '#1d2230', belt: '#ffffff', shoe: '#f4f5f7', hair: '#2a1f1a', cuff: '#ffffff',
    lead: '#e5484d', rear: '#3b82f6', def: '#e09400', highlight: '#18202b', panelInk: '#18202b',
  },
};

// Outside Electron (developing in a browser) this is emulated with localStorage.
const native = window.native || {
  loadSettings: async () => { try { return JSON.parse(localStorage.getItem('shadowboxing.settings')); } catch { return null; } },
  saveSettings: async (o) => localStorage.setItem('shadowboxing.settings', JSON.stringify(o)),
  setAlwaysOnTop: async () => false,
  toggleFullscreen: async () => {
    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.();
  },
  keepAwake: async () => false,
};

const app = {
  settings: { ...DEFAULTS },
  sound: new Sound(),
  speech: new Speech(),
  native,
  training: null,
  screen: 'home',
  palette: () => PALETTES[app.settings.theme] || PALETTES.dark,
  closeDrawers,
};
window.__app = app;

// ---------- settings ----------
let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => native.saveSettings({ ...app.settings }), 250);
}

function applyGlobal() {
  const s = app.settings;
  document.documentElement.dataset.theme = s.theme;
  app.sound.enabled = s.bellOn;
  app.sound.setVolume(s.volume);
  app.speech.enabled = s.voiceOn;
  app.speech.voiceURI = s.voiceURI;
  app.speech.rate = s.voiceRate;
  app.speech.volume = s.volume;
}

function onSettingChange(key, value) {
  app.settings = sanitizeSettings({ ...app.settings, [key]: value });
  applyGlobal();
  persist();
  if (key === 'alwaysOnTop') native.setAlwaysOnTop(app.settings.alwaysOnTop);
  if (key === 'rounds') {
    const mix = $('set-mixRounds');
    if (mix) mix.max = app.settings.rounds;
  }
  const t = app.training;
  if (PROGRAM_KEYS.includes(key) && t) {
    const e = t.engine;
    if (!e.started || e.finished) {
      t.rebuild();
      setNotice('');
    } else {
      t.pendingRebuild = true;
      setNotice('Program settings changed: the new program starts after “Reset”.');
    }
  }
  if (t) t.applySettings(key);
  if (key === 'theme' && t) t.dirty = true;
  if (key === 'voiceURI' && app.settings.voiceOn) {
    app.speech.say(app.speech.lang() === 'tr' ? 'bir, iki, slip sağ' : 'one, two, slip right');
  }
}

function setNotice(text) {
  const n = $('settingsNotice');
  n.hidden = !text;
  n.textContent = text;
}

let settingsUI = null;
function voiceOptions() {
  return app.speech.voices.map((v) => ({ value: v.voiceURI, label: `${v.name} (${v.lang})` }));
}
function voiceNote() {
  if (!app.speech.voices.length) return 'No speech voice was found on this system; voice commands may not work.';
  if (!app.speech.hasEnglish()) {
    return 'No English voice is installed. You can add one in Windows Settings › Time & language › Speech.';
  }
  return app.speech.lang() === 'tr' ? 'Commands are spoken in Turkish.' : 'Commands are spoken in English (“one, two, slip right”).';
}

// ---------- drawers ----------
function openDrawer(id) {
  closeDrawers();
  $(id).classList.add('open');
  $('scrim').classList.add('show');
  if (id === 'settingsDrawer') {
    settingsUI.render();
    setNotice(app.training?.pendingRebuild ? 'Program settings changed: the new program starts after “Reset”.' : '');
  }
}
function closeDrawers() {
  document.querySelectorAll('.drawer.open').forEach((d) => d.classList.remove('open'));
  $('scrim').classList.remove('show');
}

// ---------- screens ----------
function show(screen) {
  app.screen = screen;
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === screen));
  if (app.training) app.training.dirty = true;
}

function renderHome() {
  const grid = $('moduleGrid');
  grid.innerHTML = '';
  for (const m of MODULES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `module-card${m.primary ? ' primary' : ''}`;
    if (!m.enabled) b.disabled = true;
    b.innerHTML = `${m.enabled ? '' : '<span class="badge">Coming soon</span>'}<span class="glyph"></span><h3></h3><p></p>`;
    b.querySelector('.glyph').textContent = m.glyph;
    b.querySelector('h3').textContent = m.title;
    b.querySelector('p').textContent = m.desc;
    if (m.enabled) b.addEventListener('click', () => openModule(m));
    grid.appendChild(b);
  }
}

const dataCache = new Map();
async function openModule(mod) {
  if (!app.training || app.training.mod.id !== mod.id) {
    if (!dataCache.has(mod.id)) dataCache.set(mod.id, await loadModuleData(mod));
    app.training = new Training(app, mod, dataCache.get(mod.id));
  }
  $('moduleTitle').textContent = mod.title;
  show('training');
}

// ---------- events ----------
function bindUI() {
  $('homeSettings').addEventListener('click', () => openDrawer('settingsDrawer'));
  $('settingsBtn').addEventListener('click', () => openDrawer('settingsDrawer'));
  $('programBtn').addEventListener('click', () => openDrawer('programDrawer'));
  $('scrim').addEventListener('click', closeDrawers);
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeDrawers));
  $('backBtn').addEventListener('click', () => {
    app.training?.pause();
    closeDrawers();
    show('home');
  });
  const blurAfter = (fn) => (e) => { fn(); e.currentTarget.blur(); };
  $('playBtn').addEventListener('click', blurAfter(() => app.training?.toggle()));
  $('skipBtn').addEventListener('click', blurAfter(() => app.training?.skip()));
  $('resetBtn').addEventListener('click', blurAfter(() => { app.training?.reset(); setNotice(''); }));
  $('summaryHome').addEventListener('click', () => { app.training?.reset(); show('home'); });
  $('summaryAgain').addEventListener('click', () => { app.training?.reset(); app.training?.toggle(); });
  $('resetDefaults').addEventListener('click', () => {
    const before = { ...app.settings };
    app.settings = { ...DEFAULTS };
    applyGlobal();
    persist();
    native.setAlwaysOnTop(app.settings.alwaysOnTop);
    settingsUI.render();
    for (const k of Object.keys(DEFAULTS)) if (before[k] !== app.settings[k]) onSettingChange(k, app.settings[k]);
  });

  const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA');
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') closeDrawers();
    if (e.code === 'Space' && !isTyping(e.target)) {
      e.preventDefault();
      if (app.screen === 'training' && !e.repeat) app.training?.toggle();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && !isTyping(e.target)) e.preventDefault();
  });

  const ro = new ResizeObserver(() => { if (app.training) app.training.dirty = true; });
  ro.observe($('stage'));
}

// ---------- main loop ----------
function frame() {
  const t = app.training;
  if (t) {
    t.step();
    if (app.screen === 'training') t.render();
  }
  requestAnimationFrame(frame);
}
// requestAnimationFrame stops while the window is hidden/minimized; a backup step keeps the bell and timer going.
setInterval(() => app.training?.step(), 100);

// ---------- debugging / screenshot API ----------
window.__debug = {
  sceneList() {
    const shot = (name, extra) => ({ name, screen: 'training', ...extra });
    return [
      { name: '00-home', screen: 'home' },
      shot('01-guard', { move: null }),
      shot('02-jab-peak', { move: '1', t: 0.45 }),
      shot('03-cross-peak', { move: '2', t: 0.48 }),
      shot('04-left-hook-windup', { move: '3', t: 0.26 }),
      shot('05-left-hook-peak', { move: '3', t: 0.54 }),
      shot('06-right-hook-peak', { move: '4', t: 0.54 }),
      shot('07-left-uppercut-dip', { move: '5', t: 0.3 }),
      shot('08-left-uppercut-peak', { move: '5', t: 0.6 }),
      shot('09-right-uppercut-peak', { move: '6', t: 0.6 }),
      shot('10-body-cross', { move: '2b', t: 0.5 }),
      shot('11-slip-right', { move: 'SR', t: 0.5 }),
      shot('12-slip-left', { move: 'SL', t: 0.5 }),
      shot('13-roll-right-dip', { move: 'RR', t: 0.4 }),
      shot('14-roll-right-exit', { move: 'RR', t: 0.72 }),
      shot('15-pull-back', { move: 'PB', t: 0.5 }),
      shot('16-step-in', { move: 'IN', t: 0.6 }),
      shot('17-pivot', { move: 'PV', t: 0.5 }),
      shot('18-southpaw-cross', { move: '2', t: 0.48, stance: 'southpaw' }),
      shot('19-southpaw-hook', { move: '3', t: 0.54, stance: 'southpaw' }),
      shot('20-light-theme-hook', { move: '3', t: 0.54, theme: 'light' }),
      shot('21-settings', { move: null, drawer: 'settingsDrawer' }),
      shot('22-program', { move: null, drawer: 'programDrawer' }),
      shot('23-narrow-window', { move: '4', t: 0.54, width: 720, height: 900 }),
      shot('24-summary', { move: null, summary: true }),
    ];
  },
  async scene(sc) {
    closeDrawers();
    const restore = window.__debugRestore || { ...app.settings };
    window.__debugRestore = restore;
    app.settings = sanitizeSettings({ ...restore, stance: sc.stance || restore.stance, theme: sc.theme || 'dark', view: sc.view || 'both' });
    applyGlobal();
    document.body.classList.add('no-anim');
    if (sc.screen === 'home') { show('home'); return true; }
    await openModule(MODULES[0]);
    const t = app.training;
    t.closeSummary();
    t.animator.stance = app.settings.stance;
    t.animator.override = sc.move ? { code: sc.move, t: sc.t } : null;
    t.animator.hits = [];
    t.animator.update(0, null, { active: false });
    if (sc.move) t.renderChips([sc.move], 0, false);
    if (sc.drawer) openDrawer(sc.drawer);
    if (sc.summary) {
      t.stats = { rounds: new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), combos: 214, punches: 655 };
      t.engine.activeBase = 46 * 60 * 1000;
      t.showSummary();
    }
    t.dirty = true;
    t.render();
    return true;
  },
  /** Joint angles of a move at time t (for verification) */
  angles(code, t) {
    const a = app.training.animator;
    a.override = { code, t };
    a.update(0, null, { active: false });
    return a.skeleton.angles;
  },
};

// ---------- startup ----------
async function boot() {
  const saved = await native.loadSettings();
  app.settings = sanitizeSettings(migrateSettings(saved));
  if (saved && saved.version !== app.settings.version) persist();
  applyGlobal();
  if (app.settings.alwaysOnTop) native.setAlwaysOnTop(true);
  settingsUI = buildSettingsForm($('settingsForm'), () => app.settings, onSettingChange, { voices: voiceOptions, voiceNote });
  app.speech.onvoices = () => settingsUI.render();
  renderHome();
  bindUI();
  requestAnimationFrame(frame);
}

boot();
