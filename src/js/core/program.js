// Round program generation and mixed combination picker. Pure logic (no DOM).

/** Small PRNG for reproducible randomness (mulberry32). */
export function makeRng(seed = Date.now()) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const splitCombo = (code) => code.split('-').map((s) => s.trim()).filter(Boolean);

/**
 * Mixed picker: picks randomly from the pool, never the same combination twice in a row.
 * @param {{code:string, level:number}[]} pool
 * @param {number} count
 * @param {() => number} rng
 * @param {string|null} previous  last combination of the previous round (no repeat across the boundary either)
 */
export function pickMix(pool, count, rng, previous = null) {
  if (!pool.length) return [];
  const out = [];
  let prev = previous;
  for (let i = 0; i < count; i++) {
    const options = pool.length > 1 ? pool.filter((c) => c.code !== prev) : pool;
    const choice = options[Math.floor(rng() * options.length)];
    out.push(choice.code);
    prev = choice.code;
  }
  return out;
}

const lerp = (a, b, t) => a + (b - a) * t;

/** Level range and pause multiplier of mixed round i (0-based, m in total) */
export function mixRoundSpec(i, m, mixCfg, difficulty = 'normal') {
  const d = mixCfg.difficulty[difficulty] || mixCfg.difficulty.normal;
  const f = m <= 1 ? 1 : i / (m - 1);
  const rawMax = Math.round(lerp(mixCfg.baseMaxLevel, mixCfg.topMaxLevel, f));
  const maxLevel = Math.max(1, Math.min(4, rawMax + (d.levelShift || 0)));
  const minLevel = d.minLevelFromTop ? Math.max(1, maxLevel - d.minLevelFromTop) : 1;
  const scales = mixCfg.gapScales;
  const gapScale = lerp(scales[0], scales[scales.length - 1], f) * (d.gapMul || 1);
  return { minLevel, maxLevel, gapScale };
}

/**
 * Builds the round program.
 * @param {{rounds:number, roundSec:number, mixRounds:number, mixDifficulty:string}} settings
 * @param {{combos:{code,level}[], program:{tutorial, mix}}} data
 * @param {() => number} rng
 */
export function buildProgram(settings, data, rng) {
  const rounds = Math.max(1, settings.rounds | 0);
  const mixCount = Math.max(0, Math.min(rounds, settings.mixRounds | 0));
  const tutorialCount = rounds - mixCount;
  const tut = data.program.tutorial;
  const out = [];
  for (let r = 1; r <= tutorialCount; r++) {
    const t = tut[(r - 1) % tut.length];
    const combos = t.combos || [t.combo];
    out.push({
      round: r,
      kind: 'tutorial',
      title: t.title || combos[0],
      sequence: combos.slice(),
      blockSec: settings.roundSec / combos.length, // each combination repeats in its own slot
      tip: t.tip,
      gapScale: 1,
      label: t.title || combos[0],
    });
  }
  // How many combinations might be needed: generate plenty, assuming shortest combo + pause ≈ 1.2 s
  const perRound = Math.max(8, Math.ceil(settings.roundSec / 1.2));
  let prev = out.length ? out[out.length - 1].sequence.at(-1) : null;
  for (let i = 0; i < mixCount; i++) {
    const spec = mixRoundSpec(i, mixCount, data.program.mix, settings.mixDifficulty);
    const pool = data.combos.filter((c) => c.level >= spec.minLevel && c.level <= spec.maxLevel);
    const sequence = pickMix(pool, perRound, rng, prev);
    prev = sequence[sequence.length - 1];
    const lv = spec.minLevel === spec.maxLevel ? `Level ${spec.maxLevel}` : `Level ${spec.minLevel}–${spec.maxLevel}`;
    out.push({
      round: tutorialCount + i + 1,
      kind: 'mix',
      sequence,
      tip: data.program.mix.tip,
      gapScale: spec.gapScale,
      levels: [spec.minLevel, spec.maxLevel],
      label: `Mixed · ${lv}`,
    });
  }
  return out;
}

/**
 * Combination flow check: punches thrown with the rear hand (r) must not come back to back
 * without another move in between (2-2, 2-4, 4-6...). Doubling the lead hand (1-1, 3-5) is normal in boxing and allowed.
 * @returns {string|null} a description if there is a problem
 */
export function checkComboFlow(code, moves) {
  const parts = splitCombo(code);
  for (const p of parts) if (!moves[p]) return `unknown move: ${p}`;
  for (let i = 1; i < parts.length; i++) {
    const a = moves[parts[i - 1]], b = moves[parts[i]];
    if (a.hand === 'r' && b.hand === 'r') return `rear hand back to back: ${parts[i - 1]}-${parts[i]}`;
  }
  return null;
}
