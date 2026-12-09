import test from 'node:test';
import assert from 'node:assert/strict';
import { festiveFor } from '@kit-pulse/contracts';
import { startTestApi } from '../../testing.ts';

test('FETE-01 : fete du jour selon la date de Bujumbura, coupee ou forcee par l admin', async () => {
  assert.equal(festiveFor('2026-12-19'), null);
  assert.equal(festiveFor('2026-12-24')?.id, 'noel');
  assert.equal(festiveFor('2026-12-31')?.id, 'nouvel-an');
  assert.equal(festiveFor('2027-01-02')?.id, 'nouvel-an');
  assert.equal(festiveFor('2027-07-01', [{ date: '2027-07-01', label: 'Indépendance' }])?.greeting, 'Bonne fête : Indépendance');
  const api = await startTestApi();
  try {
    api.ctx.now = () => new Date('2026-12-24T22:30:00Z'); // 25 décembre 00:30 à Bujumbura
    const pub = await api.call('GET', '/attendance/festive');
    assert.deepEqual([pub.status, pub.json.mode, pub.json.theme.id], [200, 'auto', 'noel']);
    const admin = await api.login('admin'), member = await api.login('daniel');
    assert.equal((await api.call('PUT', '/attendance/festive', { cookie: member, body: { mode: 'off' } })).status, 403);
    assert.equal((await api.call('PUT', '/attendance/festive', { cookie: admin, body: { mode: 'off' } })).json.theme, null);
    assert.equal((await api.call('PUT', '/attendance/festive', { cookie: admin, body: { mode: 'nouvel-an' } })).json.theme.id, 'nouvel-an');
    assert.equal((await api.call('GET', '/attendance/festive')).json.theme.id, 'nouvel-an');
  } finally { await api.close(); }
});
