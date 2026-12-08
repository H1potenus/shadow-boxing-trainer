// Settings defaults and validation (pure logic).

export const SETTINGS_VERSION = 2;

export const DEFAULTS = Object.freeze({
  version: SETTINGS_VERSION,
  rounds: 10,
  roundSec: 180,
  restSec: 60,
  prepSec: 10,
  speed: 0.4, // punch speed (animation tempo); slow: the movement is easy to follow
  comboGap: 2.5, // pause between combinations (s)
  mixRounds: 3,
  mixDifficulty: 'normal',
  voiceOn: true,
  voiceURI: 'auto',
  voiceRate: 1.05,
  bellOn: true,
  volume: 0.8,
  stance: 'orthodox',
  view: 'both',
  theme: 'dark',
  alwaysOnTop: false,
});

const RANGES = {
  rounds: [1, 30, 1],
  roundSec: [15, 900, 1],
  restSec: [0, 600, 1],
  prepSec: [0, 120, 1],
  version: [0, 99, 1],
  speed: [0.25, 2.0, 0.01],
  comboGap: [0.3, 10, 0.05],
  mixRounds: [0, 30, 1],
  voiceRate: [0.6, 1.6, 0.01],
  volume: [0, 1, 0.01],
};
const ENUMS = {
  mixDifficulty: ['easy', 'normal', 'hard'],
  stance: ['orthodox', 'southpaw'],
  view: ['both', 'fpv', 'side'],
  theme: ['dark', 'light'],
};

/** Turns settings loaded from disk (possibly missing/corrupt) into a safe object. */
export function sanitizeSettings(input) {
  const out = { ...DEFAULTS };
  if (!input || typeof input !== 'object') return out;
  for (const [k, def] of Object.entries(DEFAULTS)) {
    const v = input[k];
    if (v === undefined || v === null) continue;
    if (RANGES[k]) {
      const n = Number(v);
      if (!Number.isFinite(n)) continue;
      const [lo, hi, step] = RANGES[k];
      out[k] = Math.min(hi, Math.max(lo, step >= 1 ? Math.round(n) : n));
    } else if (ENUMS[k]) {
      if (ENUMS[k].includes(v)) out[k] = v;
    } else if (typeof def === 'boolean') {
      out[k] = !!v;
    } else if (typeof def === 'string') {
      out[k] = String(v);
    }
  }
  out.mixRounds = Math.min(out.mixRounds, out.rounds);
  return out;
}

/**
 * Migrates settings saved by an older version to the new defaults (one time).
 * v2: the program (10×3 min, 1 min rest, 3 mixed) and punch speed (0.40) reset to defaults;
 *     personal preferences such as voice, theme and stance are kept.
 */
export function migrateSettings(input) {
  if (!input || typeof input !== 'object') return input;
  const v = Number(input.version) || 1;
  if (v >= SETTINGS_VERSION) return input;
  const out = { ...input, version: SETTINGS_VERSION };
  for (const k of [...PROGRAM_KEYS, 'speed']) out[k] = DEFAULTS[k];
  return out;
}

/** Settings that affect the program (round structure): the program is rebuilt when they change. */
export const PROGRAM_KEYS = ['rounds', 'roundSec', 'restSec', 'prepSec', 'mixRounds', 'mixDifficulty'];
