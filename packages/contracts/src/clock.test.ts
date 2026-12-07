// L'heure affichée est celle du serveur, à Bujumbura, quel que soit le réglage de l'appareil.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSiteDays, clockOffset, noteServerTime, serverNow, siteDay, siteFormat, siteInstant, siteMinutes, siteMonday, siteParts, siteTime } from './clock.ts';
import { lateness } from './lateness.ts';

test('heure murale de Bujumbura (UTC+2) indépendante du fuseau de la machine', () => {
  const t = new Date('2026-12-01T06:08:30Z');
  assert.equal(siteTime(t), '08:08');
  assert.equal(siteDay(t), '2026-12-01');
  assert.equal(siteParts(t).weekday, 2);
  assert.equal(siteMinutes(t), 8 * 60 + 8.5);
  assert.equal(siteDay('2026-12-01T22:30:00Z'), '2026-12-02', 'après 22:00 UTC, on est déjà le lendemain à Bujumbura');
  assert.equal(siteFormat(t, { weekday: 'long', day: 'numeric', month: 'long' }), 'mardi 1 décembre');
});

test('heure murale → instant, jours et lundis', () => {
  assert.equal(siteInstant('2026-12-01', '08:00').toISOString(), '2026-12-01T06:00:00.000Z');
  assert.equal(addSiteDays('2026-12-31', 1), '2027-01-01');
  assert.equal(siteMonday('2026-12-06'), '2026-11-30');
});

test('un appareil en retard d’une heure affiche quand même l’heure du serveur', () => {
  const sent = Date.now();
  noteServerTime(sent + 3_600_000, sent, sent);
  assert.ok(Math.abs(clockOffset() - 3_600_000) < 5);
  assert.ok(Math.abs(serverNow().getTime() - (Date.now() + 3_600_000)) < 50);
  noteServerTime(Date.now(), Date.now(), Date.now());
});

test('le retard se calcule à l’heure de Bujumbura', () => {
  const schedule = [2].map((weekday) => ({ weekday, startTime: '08:00', graceMinutes: 10 }));
  const late = lateness({ now: new Date('2026-12-01T06:25:00Z'), schedule });
  assert.deepEqual(late, { kind: 'running', minutes: 15, start: '08:00', limit: '08:10' });
  assert.equal(lateness({ now: new Date('2026-12-01T06:05:00Z'), schedule }), null);
});
