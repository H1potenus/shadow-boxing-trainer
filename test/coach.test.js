import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Coach } from '../src/js/core/coach.js';

const DUR = { 1: 0.4, 2: 0.5, SR: 0.5 };
const mk = () => new Coach({ moveDuration: (c) => DUR[c], callLead: 1, moveGap: 0.1 });

test('combination: call, sequential moves, pause, repeat', () => {
  const c = mk();
  c.start({ sequence: ['1-2'], gap: 2 }, { firstDelay: 0.5 });
  const all = [];
  for (let i = 0; i < 100; i++) all.push(...c.update(0.05)); // 5 s
  const kinds = all.map((e) => e.type + (e.code ? `:${e.code}` : ''));
  assert.deepEqual(kinds.slice(0, 6), ['combo:1-2', 'moveStart:1', 'moveEnd:1', 'moveStart:2', 'moveEnd:2', 'comboEnd:1-2']);
  // 0.5 + 1 + 0.4+0.1 + 0.5+0.1 = 2.6 s, +2 pause => second combo at 4.6 s
  assert.equal(all.filter((e) => e.type === 'combo').length, 2);
});

test('a large dt is processed in the right order in one step', () => {
  const a = mk(), b = mk();
  a.start({ sequence: ['1-2'], gap: 2 }, { firstDelay: 0.5 });
  b.start({ sequence: ['1-2'], gap: 2 }, { firstDelay: 0.5 });
  const big = a.update(3);
  const small = [];
  for (let i = 0; i < 300; i++) small.push(...b.update(0.01));
  assert.deepEqual(big.map((e) => e.type), small.map((e) => e.type));
});

test('a combination that does not fit before round end is not started', () => {
  const c = mk();
  c.start({ sequence: ['1-2-SR'], gap: 1 }, { firstDelay: 0.2 });
  const evs = c.update(0.3, 1.5); // the combination takes ~2.7 s, 1.5 s left
  assert.equal(evs.length, 0);
  assert.equal(c.current().state, 'hold');
});

test('move progress is read via current()', () => {
  const c = mk();
  c.start({ sequence: ['1'], gap: 1 }, { firstDelay: 0 });
  c.update(1.2); // call 1 s + 0.2 s of movement
  const cur = c.current();
  assert.equal(cur.moveCode, '1');
  assert.ok(Math.abs(cur.moveT - 0.5) < 1e-9);
});

test('tutorial set: the round is split into slots, each slot repeats its own combination', () => {
  const c = mk();
  c.start({ sequence: ['1', '2', '1-2'], gap: 0.5, blockSec: 10 }, { firstDelay: 0 });
  const seen = [];
  for (let i = 0; i < 300; i++) {
    for (const e of c.update(0.1, 30 - i * 0.1)) if (e.type === 'combo') seen.push([+(i * 0.1).toFixed(1), e.code]);
  }
  const at = (code) => seen.filter((x) => x[1] === code).map((x) => x[0]);
  assert.ok(at('1').length >= 3 && at('1').every((t) => t < 10), '1 repeats in the first slot');
  assert.ok(at('2').length >= 3 && at('2').every((t) => t >= 10 && t < 20));
  assert.ok(at('1-2').length >= 2 && at('1-2').every((t) => t >= 20));
});
