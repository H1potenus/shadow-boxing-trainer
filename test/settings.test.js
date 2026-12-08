import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, sanitizeSettings, migrateSettings } from '../src/js/core/settings.js';

test('defaults: 10 rounds, 3 min, 1 min rest, 3 mixed, punch speed 0.40', () => {
  assert.equal(DEFAULTS.rounds, 10);
  assert.equal(DEFAULTS.roundSec, 180);
  assert.equal(DEFAULTS.restSec, 60);
  assert.equal(DEFAULTS.mixRounds, 3);
  assert.equal(DEFAULTS.speed, 0.4);
});

test('old saved settings migrate once to the default program, personal preferences are kept', () => {
  const old = { rounds: 16, roundSec: 120, speed: 0.5, voiceURI: 'Microsoft Mark', theme: 'light' };
  const s = sanitizeSettings(migrateSettings(old));
  assert.equal(s.rounds, 10);
  assert.equal(s.roundSec, 180);
  assert.equal(s.speed, 0.4);
  assert.equal(s.voiceURI, 'Microsoft Mark');
  assert.equal(s.theme, 'light');
  // settings saved by the new version are not overwritten again
  const again = sanitizeSettings(migrateSettings({ ...s, rounds: 12 }));
  assert.equal(again.rounds, 12);
});

test('invalid values are clamped to their limits', () => {
  const s = sanitizeSettings({ rounds: 999, speed: 'x', stance: 'wrong', mixRounds: 50 });
  assert.equal(s.rounds, 30);
  assert.equal(s.speed, DEFAULTS.speed);
  assert.equal(s.stance, 'orthodox');
  assert.equal(s.mixRounds, 30);
});
