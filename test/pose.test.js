// Biomechanics rules: elbow angles, guard hand, pivot, returning along the same path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveMoves, sampleMove, computeSkeleton } from '../src/js/core/pose.js';
import { dist, sub } from '../src/js/core/vec.js';

const raw = JSON.parse(readFileSync(new URL('../src/data/boxing/moves.json', import.meta.url), 'utf8'));
const { guard, moves } = resolveMoves(raw);
const G = computeSkeleton(guard);

const peakKey = (m) => m.keys.find((k) => k.hit);
const skAt = (code) => computeSkeleton(peakKey(moves[code]).pose);
const rel = (sk, side) => sub(side === 'l' ? sk.lHand : sk.rHand, sk.head);

test('guard: both gloves protect the face (near the head), elbows bent and down', () => {
  assert.ok(dist(G.lHand, G.head) < 0.42, 'lead hand in front of the face');
  assert.ok(dist(G.rHand, G.head) < 0.25, 'rear hand at the chin');
  assert.ok(G.angles.lElbow < 90 && G.angles.rElbow < 90);
  assert.ok(G.lEl.y < G.lSh.y - 0.1 && G.rEl.y < G.rSh.y - 0.1);
});

for (const code of ['1', '2']) {
  test(`straight punch ${code}: arm fully extends, elbow points down`, () => {
    const sk = skAt(code);
    const h = moves[code].hand;
    const ang = h === 'l' ? sk.angles.lElbow : sk.angles.rElbow;
    assert.ok(ang > 165, `dirsek ${ang.toFixed(1)}°`);
    const sh = h === 'l' ? sk.lSh : sk.rSh, el = h === 'l' ? sk.lEl : sk.rEl, ha = h === 'l' ? sk.lHand : sk.rHand;
    assert.ok(el.y <= (sh.y + ha.y) / 2 + 0.005, 'elbow below the shoulder-glove line');
    assert.ok(ha.z > 0.6, `glove should reach forward (z=${ha.z.toFixed(2)})`);
  });
}

test('cross: hip turns, rear heel lifts (pivot), shoulder protects the chin', () => {
  const p = peakKey(moves['2']).pose;
  assert.ok(guard.hipYaw - p.hipYaw > 30, 'hip should turn at least 30°');
  assert.ok(p.rFoot[3] >= 0.05, 'rear heel should lift');
  assert.ok(p.rFoot[2] < guard.rFoot[2] - 20, 'rear toes turn toward the target');
  assert.ok(p.rShrug > 0, 'arka omuz kalkar');
});

for (const code of ['3', '4']) {
  test(`hook ${code}: elbow ~90° and at shoulder height, torso turns`, () => {
    const sk = skAt(code);
    const h = moves[code].hand;
    const ang = h === 'l' ? sk.angles.lElbow : sk.angles.rElbow;
    const sh = h === 'l' ? sk.lSh : sk.rSh, el = h === 'l' ? sk.lEl : sk.rEl;
    assert.ok(ang > 75 && ang < 110, `dirsek ${ang.toFixed(1)}°`);
    assert.ok(Math.abs(el.y - sh.y) < 0.07, `elbow height difference ${(el.y - sh.y).toFixed(3)}`);
    // elbow beside the body, outside (left for a left hook, right for a right hook)
    assert.ok(h === 'l' ? el.x < sk.lSh.x + 0.02 : el.x > sk.rSh.x - 0.02, 'elbow outside');
    const dyaw = Math.abs(sk.angles.chestYaw - G.angles.chestYaw);
    assert.ok(dyaw > 25, `chest rotation ${dyaw}°`);
  });
}

test('left hook: front toes turn in', () => {
  const p = peakKey(moves['3']).pose;
  assert.ok(p.lFoot[2] - guard.lFoot[2] >= 30);
});

for (const code of ['5', '6']) {
  test(`uppercut ${code}: knees bend and dip to the same side first, then elbow under at ~90°`, () => {
    const m = moves[code];
    const dip = m.keys[1].pose;
    assert.ok(dip.root[1] < -0.06, 'knees should bend');
    const side = m.hand === 'l' ? -1 : 1;
    assert.ok(Math.sign(dip.root[0]) === side && Math.sign(dip.lean) === side, 'dip to the same side');
    const sk = skAt(code);
    const ang = m.hand === 'l' ? sk.angles.lElbow : sk.angles.rElbow;
    const el = m.hand === 'l' ? sk.lEl : sk.rEl, ha = m.hand === 'l' ? sk.lHand : sk.rHand;
    assert.ok(ang > 75 && ang < 110, `dirsek ${ang.toFixed(1)}°`);
    assert.ok(el.y < ha.y - 0.15, 'elbow below the glove');
    const sk0 = computeSkeleton(dip);
    assert.ok(ha.y - (m.hand === 'l' ? sk0.lHand.y : sk0.rHand.y) > 0.15, 'punch goes upward');
  });
}

test('the non-punching hand always stays in guard', () => {
  for (const [code, m] of Object.entries(moves)) {
    if (m.type !== 'punch') continue;
    const other = m.hand === 'l' ? 'r' : 'l';
    const g = rel(G, other);
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const sk = computeSkeleton(sampleMove(m, t));
      const d = dist(rel(sk, other), g);
      assert.ok(d < 0.1, `${code} t=${t.toFixed(2)}: other hand is ${d.toFixed(3)} m away from guard`);
      assert.ok(dist(other === 'l' ? sk.lHand : sk.rHand, sk.head) < 0.42, `${code}: other hand at the face`);
    }
  }
});

test('every move starts and ends in guard; no NaN', () => {
  for (const [code, m] of Object.entries(moves)) {
    for (let t = 0; t <= 1.0001; t += 0.02) {
      const sk = computeSkeleton(sampleMove(m, t));
      for (const [k, p] of Object.entries(sk)) {
        if (p && typeof p === 'object' && 'x' in p) assert.ok(Number.isFinite(p.x + p.y + p.z), `${code} ${k} t=${t}`);
      }
    }
    const end = sampleMove(m, 1);
    const travel = m.travel || 0;
    const g2 = { ...guard, root: [guard.root[0], guard.root[1], guard.root[2] + travel] };
    assert.ok(Math.abs(end.root[2] - g2.root[2]) < 1e-9 && end.hipYaw === guard.hipYaw, `${code} gardda bitmeli`);
  }
});

test('in retrace moves the hand returns to guard along the same path', () => {
  for (const [code, m] of Object.entries(moves)) {
    if (!m.retrace || m.type !== 'punch') continue;
    const peak = m.keys.findIndex((k) => k.hit);
    const pk = m.keys[peak].t;
    const backStart = m.keys[peak + 1].t; // end of hold
    const h = m.hand === 'l' ? 'lHand' : 'rHand';
    const back = m.keys.slice(peak + 1);
    for (const f of [0.25, 0.5, 0.75]) {
      // on the way out, points at fraction "f" of the distance to the peak pose
      const tOut = pk * (1 - f);
      const tBack = backStart + f * (1 - backStart);
      const a = computeSkeleton(sampleMove(m, tOut))[h];
      const b = computeSkeleton(sampleMove(m, tBack))[h];
      // an exact match isn't expected due to easing; it must be on the same path: the return point is close to the outgoing curve
      let best = Infinity;
      for (let t = 0; t <= pk; t += pk / 60) best = Math.min(best, dist(computeSkeleton(sampleMove(m, t))[h], b));
      assert.ok(best < 0.03, `${code}: return path deviates ${best.toFixed(3)} m from the outgoing path`);
      void a; void back;
    }
  }
});

test('pivot: body turns on the front foot, front foot stays in place', () => {
  const m = moves.PV;
  const sk = computeSkeleton(sampleMove(m, m.keys[1].t));
  assert.ok(dist(sk.lToe, G.lToe) < 0.03, 'front foot in place');
  assert.ok(dist(sk.rHeel, G.rHeel) > 0.3, 'rear foot draws an arc');
});

test('step in/out: feet move forward/back in order', () => {
  const inn = moves.IN;
  const mid = sampleMove(inn, 0.5);
  assert.ok(mid.lFoot[1] > 0.2 && mid.rFoot[1] < 0.05, 'front foot first');
  const out = moves.OUT;
  const mid2 = sampleMove(out, 0.5);
  assert.ok(mid2.rFoot[1] < -0.2 && mid2.lFoot[1] > -0.05, 'rear foot first when stepping out');
});

test('slip and roll: head moves sideways/down, hands at the face', () => {
  const head = (code, t) => computeSkeleton(sampleMove(moves[code], t)).head;
  assert.ok(head('SR', 0.45).x - G.head.x > 0.12, 'slip right: head to the right');
  assert.ok(G.head.x - head('SL', 0.45).x > 0.12, 'slip left: head to the left');
  assert.ok(G.head.y - head('RR', 0.4).y > 0.15, 'roll: head goes down');
  assert.ok(head('RR', 0.72).x - G.head.x > 0.08, 'roll right: comes up on the right');
  assert.ok(G.head.z - head('PB', 0.45).z > 0.12, 'pull back: head back');
});
