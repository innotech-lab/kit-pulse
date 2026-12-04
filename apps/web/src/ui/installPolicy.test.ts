import { test } from 'node:test';
import assert from 'node:assert/strict';
import { laterPref, parsePref, shouldPropose, SNOOZE_DAYS } from './installPolicy.ts';

const base = { installed: false, capable: true, shownThisSession: false, pref: null, now: 1_000_000 };

test('proposée à la première connexion quand le navigateur sait installer', () => {
  assert.equal(shouldPropose(base), true);
});

test('jamais si déjà installée, navigateur incapable, ou déjà montrée dans la session', () => {
  assert.equal(shouldPropose({ ...base, installed: true }), false);
  assert.equal(shouldPropose({ ...base, capable: false }), false);
  assert.equal(shouldPropose({ ...base, shownThisSession: true }), false);
});

test('« Plus tard » : rien pendant 7 jours, puis de nouveau', () => {
  const pref = laterPref(base.now);
  assert.equal(shouldPropose({ ...base, pref, now: base.now + (SNOOZE_DAYS * 86_400_000) - 1 }), false);
  assert.equal(shouldPropose({ ...base, pref, now: base.now + SNOOZE_DAYS * 86_400_000 }), true);
});

test('« Ne plus me proposer » et installée : plus jamais', () => {
  assert.equal(shouldPropose({ ...base, pref: { state: 'never' } }), false);
  assert.equal(shouldPropose({ ...base, pref: { state: 'installed' } }), false);
});

test('une préférence abîmée ne bloque pas la proposition', () => {
  assert.equal(parsePref('{oops'), null);
  assert.equal(parsePref(JSON.stringify({ state: 'later' })), null);
  assert.deepEqual(parsePref(JSON.stringify({ state: 'never' })), { state: 'never' });
});
