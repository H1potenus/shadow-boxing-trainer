import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveTwoBone, jointAngle } from '../src/js/core/ik.js';
import { v3, dist, sub, dot, norm } from '../src/js/core/vec.js';

const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('bone lengths are kept and the end reaches the target', () => {
  const root = v3(0, 1.4, 0);
  const target = v3(0.1, 1.5, 0.4);
  const r = solveTwoBone(root, target, 0.3, 0.29, v3(0, -1, 0));
  assert.ok(close(dist(root, r.mid), 0.3));
  assert.ok(close(dist(r.mid, r.end), 0.29));
  assert.ok(dist(r.end, target) < 1e-6);
  assert.equal(r.reached, true);
});

test('for an unreachable target the arm fully extends (straight punch)', () => {
  const root = v3(0, 0, 0);
  const r = solveTwoBone(root, v3(0, 0, 2), 0.3, 0.29, v3(0, -1, 0));
  assert.equal(r.reached, false);
  assert.ok(r.angle > 179, `elbow angle ${r.angle}`);
  assert.ok(close(r.end.z, 0.59, 1e-4));
});

test('the elbow bends toward the pole direction', () => {
  const root = v3(0, 0, 0);
  const target = v3(0, 0, 0.42);
  for (const pole of [v3(0, -1, 0), v3(-1, 0, 0), v3(1, 0.3, 0)]) {
    const r = solveTwoBone(root, target, 0.3, 0.29, pole);
    const axis = norm(sub(target, root));
    const off = sub(r.mid, root);
    const perp = sub(off, { x: axis.x * dot(off, axis), y: axis.y * dot(off, axis), z: axis.z * dot(off, axis) });
    assert.ok(dot(perp, pole) > 0, 'the elbow should be on the pole side');
  }
});

test('elbow is ~90° when distance ≈ √(l1²+l2²)', () => {
  const d = Math.hypot(0.3, 0.29);
  const r = solveTwoBone(v3(0, 0, 0), v3(0, 0, d), 0.3, 0.29, v3(1, 0, 0));
  assert.ok(Math.abs(r.angle - 90) < 0.01, `angle ${r.angle}`);
});

test('the solution is valid even if the pole is parallel to the axis (no NaN)', () => {
  const r = solveTwoBone(v3(0, 0, 0), v3(0, 0, 0.3), 0.3, 0.29, v3(0, 0, 1));
  for (const k of ['x', 'y', 'z']) assert.ok(Number.isFinite(r.mid[k]));
  assert.ok(close(dist(v3(0, 0, 0), r.mid), 0.3));
});

test('jointAngle', () => {
  assert.ok(close(jointAngle(v3(1, 0, 0), v3(0, 0, 0), v3(0, 1, 0)), 90));
  assert.ok(close(jointAngle(v3(-1, 0, 0), v3(0, 0, 0), v3(1, 0, 0)), 180));
});
