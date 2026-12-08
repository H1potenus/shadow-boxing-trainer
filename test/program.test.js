import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildProgram, pickMix, makeRng, mixRoundSpec, checkComboFlow, splitCombo } from '../src/js/core/program.js';
import { resolveMoves } from '../src/js/core/pose.js';
import { DEFAULTS } from '../src/js/core/settings.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../src/data/boxing/${f}`, import.meta.url), 'utf8'));
const data = { moves: load('moves.json'), combos: load('combos.json').combos, program: load('program.json') };
const { moves } = resolveMoves(data.moves);

test('default program: 10 rounds, first 7 themed sets, last 3 mixed', () => {
  const p = buildProgram(DEFAULTS, data, makeRng(1));
  assert.equal(p.length, 10);
  const tut = p.slice(0, 7);
  assert.ok(tut.every((r) => r.kind === 'tutorial' && r.sequence.length >= 3 && r.tip && r.title));
  assert.deepEqual(tut.map((r) => r.title), ['Straight punches', 'Hooks', 'Uppercuts', 'Body and head', 'Slip and counter', 'Roll and pull back', 'Footwork']);
  // slots divide the round exactly
  tut.forEach((r) => assert.equal(r.blockSec * r.sequence.length, DEFAULTS.roundSec));
  assert.deepEqual(p.slice(7).map((r) => r.kind), ['mix', 'mix', 'mix']);
});

test('tutorial sets cover all basic moves (including 5)', () => {
  const p = buildProgram(DEFAULTS, data, makeRng(1)).slice(0, 7);
  const used = new Set(p.flatMap((r) => r.sequence.flatMap(splitCombo)));
  for (const c of ['1', '2', '3', '4', '5', '6', '1b', '2b', '3b', 'SL', 'SR', 'RL', 'RR', 'PB', 'IN', 'OUT', 'PV']) {
    assert.ok(used.has(c), `${c} is missing from the tutorial rounds`);
  }
});

test('mixed rounds: pool levels 1–2, 1–3, 1–4; the pause gets shorter each round', () => {
  const p = buildProgram(DEFAULTS, data, makeRng(7));
  const mix = p.slice(7);
  assert.deepEqual(mix.map((r) => r.levels), [[1, 2], [1, 3], [1, 4]]);
  assert.ok(mix[0].gapScale > mix[1].gapScale && mix[1].gapScale > mix[2].gapScale);
  const levelOf = Object.fromEntries(data.combos.map((c) => [c.code, c.level]));
  mix.forEach((r) => r.sequence.forEach((c) => assert.ok(levelOf[c] <= r.levels[1], `${c} should not be in the round ${r.round} pool`)));
  // round 10 should pick from all levels (level 4 appears given enough samples)
  assert.ok(mix[2].sequence.some((c) => levelOf[c] === 4));
});

test('mixed picker never repeats a combination back to back (across rounds too)', () => {
  const rng = makeRng(42);
  const pool = data.combos.filter((c) => c.level <= 2);
  const seq = pickMix(pool, 500, rng, '1-2');
  assert.notEqual(seq[0], '1-2');
  for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1]);
  const p = buildProgram(DEFAULTS, data, makeRng(3));
  for (let r = 1; r < p.length; r++) {
    const prev = p[r - 1].sequence.at(-1);
    assert.notEqual(p[r].sequence[0], prev);
  }
});

test('the same seed produces the same program', () => {
  const a = buildProgram(DEFAULTS, data, makeRng(99));
  const b = buildProgram(DEFAULTS, data, makeRng(99));
  assert.deepEqual(a, b);
});

test('difficulty changes the level ceiling and the pause', () => {
  const mixCfg = data.program.mix;
  const easy = mixRoundSpec(0, 3, mixCfg, 'easy');
  const hard = mixRoundSpec(0, 3, mixCfg, 'hard');
  assert.ok(easy.maxLevel < hard.maxLevel);
  assert.ok(easy.gapScale > hard.gapScale);
  assert.equal(mixRoundSpec(0, 1, mixCfg, 'normal').maxLevel, 4, 'a single mixed round uses all levels');
});

test('the program adapts to few / many rounds', () => {
  const p3 = buildProgram({ ...DEFAULTS, rounds: 3, mixRounds: 5 }, data, makeRng(1));
  assert.equal(p3.length, 3);
  assert.ok(p3.every((r) => r.kind === 'mix'));
  const p12 = buildProgram({ ...DEFAULTS, rounds: 12, mixRounds: 2 }, data, makeRng(1));
  assert.equal(p12[7].title, 'Straight punches', 'the tutorial list starts over');
  assert.equal(p12.filter((r) => r.kind === 'mix').length, 2);
});

test('every combination in the library is valid and flows', () => {
  for (const c of data.combos) {
    const problem = checkComboFlow(c.code, moves);
    assert.equal(problem, null, `${c.code}: ${problem}`);
    assert.ok([1, 2, 3, 4].includes(c.level));
  }
  for (const t of data.program.tutorial) for (const c of t.combos) assert.equal(checkComboFlow(c, moves), null, c);
  assert.ok(checkComboFlow('2-4', moves), 'rear hand back to back should be caught');
  assert.deepEqual(splitCombo('RR-RL-3-5'), ['RR', 'RL', '3', '5']);
});
