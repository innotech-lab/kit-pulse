import test from 'node:test';
import assert from 'node:assert/strict';
import { festiveFor } from '@kit-pulse/contracts';
import { startTestApi } from '../../testing.ts';

test('FETE-01 : chaque fete a son theme, selon la date de Bujumbura ; aucun theme generique', () => {
  const id = (day: string, holidays: { date: string; label: string }[] = []) => festiveFor(day, holidays)?.id ?? null;
  assert.equal(id('2026-12-19'), null);
  assert.equal(id('2026-12-24'), 'noel');
  assert.equal(festiveFor('2026-12-31')?.greeting, 'Bonne année 2027 !');
  assert.equal(festiveFor('2027-01-02')?.greeting, 'Bonne année 2027 !');
  assert.equal(id('2027-05-01'), 'travail');
  assert.equal(id('2027-08-15'), 'assomption');
  assert.equal(id('2027-11-01'), 'toussaint');
  // Aïd : calcul lunaire (Umm al-Qura), veille → surlendemain
  assert.equal(id('2026-03-20'), 'aid-fitr');
  assert.equal(id('2026-05-27'), 'aid-adha');
  assert.equal(id('2026-03-25'), null);
  // Un Aïd enregistré dans les jours fériés prime (la lune peut décaler d'un jour)
  assert.equal(id('2026-03-24', [{ date: '2026-03-23', label: 'Aïd el-Fitr' }]), 'aid-fitr');
  assert.equal(id('2026-05-31', [{ date: '2026-05-30', label: 'Tabaski' }]), 'aid-adha');
  // Jour férié national sans thème propre : rien (pas de thème générique)
  assert.equal(id('2027-07-01', [{ date: '2027-07-01', label: 'Indépendance' }]), null);
});

test('FETE-01 : theme public, coupe ou force par l admin', async () => {
  const api = await startTestApi();
  try {
    api.ctx.now = () => new Date('2026-12-24T22:30:00Z'); // 25 décembre 00:30 à Bujumbura
    const pub = await api.call('GET', '/attendance/festive');
    assert.deepEqual([pub.status, pub.json.mode, pub.json.theme.id], [200, 'auto', 'noel']);
    const admin = await api.login('admin'), member = await api.login('daniel');
    assert.equal((await api.call('PUT', '/attendance/festive', { cookie: member, body: { mode: 'off' } })).status, 403);
    assert.equal((await api.call('PUT', '/attendance/festive', { cookie: admin, body: { mode: 'off' } })).json.theme, null);
    const forced = await api.call('PUT', '/attendance/festive', { cookie: admin, body: { mode: 'nouvel-an' } });
    assert.deepEqual([forced.json.theme.id, forced.json.theme.greeting], ['nouvel-an', 'Bonne année 2027 !']);
    assert.equal((await api.call('PUT', '/attendance/festive', { cookie: admin, body: { mode: 'fete' } })).status, 400);
    assert.equal((await api.call('GET', '/attendance/festive')).json.theme.id, 'nouvel-an');
  } finally { await api.close(); }
});
