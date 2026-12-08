import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TimerEngine, buildPhases } from '../src/js/core/timer.js';

const S = 1000;
const types = (evs) => evs.map((e) => e.type);

test('buildPhases: get-ready + round/rest order, no rest after the last round', () => {
  const p = buildPhases({ rounds: 3, roundSec: 180, restSec: 60, prepSec: 10 });
  assert.deepEqual(p.map((x) => x.kind), ['prep', 'round', 'rest', 'round', 'rest', 'round']);
  assert.equal(p[1].round, 1);
  assert.equal(p[2].next, 2);
  const noPrep = buildPhases({ rounds: 2, roundSec: 60, restSec: 0, prepSec: 0 });
  assert.deepEqual(noPrep.map((x) => x.kind), ['round', 'round']);
});

test('time follows real time; phase changes are right even when frames are skipped', () => {
  const e = new TimerEngine(buildPhases({ rounds: 2, roundSec: 5, restSec: 3, prepSec: 2 }));
  let evs = e.start(0);
  assert.deepEqual(types(evs), ['phaseStart']);
  assert.equal(e.phase.kind, 'prep');
  // one big jump: 2 s get-ready + 5 s round + 1 s rest
  evs = e.tick(8 * S);
  const ends = evs.filter((x) => x.type === 'phaseEnd').map((x) => x.phase.kind);
  assert.deepEqual(ends, ['prep', 'round']);
  assert.equal(e.phase.kind, 'rest');
  assert.ok(Math.abs(e.elapsed(8 * S) - 1 * S) < 1e-6, 'the overflow should carry into the next phase');
  assert.ok(Math.abs(e.remaining(8 * S) - 2 * S) < 1e-6);
});

test('pausing freezes time, resuming continues from where it stopped', () => {
  const e = new TimerEngine([{ kind: 'round', duration: 10, round: 1 }]);
  e.start(0);
  e.tick(3 * S);
  e.pause(3 * S);
  assert.equal(e.remaining(100 * S), 7 * S);
  e.start(100 * S);
  assert.equal(e.remaining(101 * S), 6 * S);
  assert.equal(e.totalActiveMs(101 * S), 4 * S);
});

test('second events: last 10 s and last 3 s are caught, skipped seconds are reported too', () => {
  const e = new TimerEngine([{ kind: 'round', duration: 12, round: 1 }]);
  e.start(0);
  let evs = e.tick(1.5 * S);
  assert.deepEqual(evs.filter((x) => x.type === 'second').map((x) => x.remaining), [11]);
  evs = e.tick(9.2 * S); // 11 -> 3 was skipped
  assert.deepEqual(evs.filter((x) => x.type === 'second').map((x) => x.remaining), [10, 9, 8, 7, 6, 5, 4, 3]);
});

test('done event and total active time at the end', () => {
  const e = new TimerEngine([{ kind: 'round', duration: 2, round: 1 }, { kind: 'rest', duration: 1 }]);
  e.start(0);
  e.pause(1 * S);
  e.start(10 * S);
  const evs = e.tick(20 * S);
  assert.ok(types(evs).includes('done'));
  assert.equal(e.finished, true);
  assert.equal(e.running, false);
  assert.equal(e.totalActiveMs(30 * S), 3 * S);
});

test('skip and jumpTo', () => {
  const e = new TimerEngine(buildPhases({ rounds: 3, roundSec: 60, restSec: 30, prepSec: 5 }));
  e.start(0);
  let evs = e.skip(1 * S);
  assert.deepEqual(types(evs), ['phaseEnd', 'phaseStart']);
  assert.equal(evs[0].skipped, true);
  assert.equal(e.phase.kind, 'round');
  evs = e.jumpTo(5, 2 * S); // round 3
  assert.equal(e.phase.round, 3);
  assert.equal(e.remaining(2 * S), 60 * S);
  assert.equal(e.running, true);
});
