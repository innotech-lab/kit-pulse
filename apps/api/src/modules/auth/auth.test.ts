import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestApi } from '../../testing.ts';

test('changement obligatoire : autres routes bloquees, verification et changement', async (t) => {
  const api = await startTestApi(); t.after(() => api.close());
  const cookie = await api.login('daniel');
  api.ctx.db.prepare('UPDATE users SET must_change_password = 1 WHERE id = 4').run();
  const blocked = await api.call('GET', '/tasks/me?from=2026-11-25&to=2026-11-25', { cookie });
  assert.equal(blocked.status, 403); assert.equal(blocked.json.error.code, 'MUST_CHANGE_PASSWORD');
  assert.equal((await api.call('GET', '/auth/me', { cookie })).status, 200);
  assert.equal((await api.call('POST', '/auth/change-password', { cookie, body: { current: 'incorrect', next: 'Nouveau-secret-123' } })).status, 401);
  assert.equal((await api.call('POST', '/auth/change-password', { cookie, body: { current: 'KitPulse-dev-2026', next: 'KitPulse-dev-2026' } })).status, 400);
  const changed = await api.call('POST', '/auth/change-password', { cookie, body: { current: 'KitPulse-dev-2026', next: 'Nouveau-secret-123' } });
  assert.equal(changed.json.mustChangePassword, false);
  assert.equal((await api.call('GET', '/tasks/me?from=2026-11-25&to=2026-11-25', { cookie })).status, 200);
});

test('connexion, /me, deconnexion', async (t) => {
  const api = await startTestApi(); t.after(() => api.close());
  const cookie = await api.login('daniel');
  const me = await api.call('GET', '/auth/me', { cookie });
  assert.equal(me.json.badgeId, 'KH-004');
  assert.equal('password_hash' in me.json, false);
  await api.call('POST', '/auth/logout', { cookie });
  assert.equal((await api.call('GET', '/auth/me', { cookie })).status, 401);
});
test('un compte desactive perd immediatement son acces', async (t) => {
  const api = await startTestApi(); t.after(() => api.close());
  const cookie = await api.login('daniel');
  api.ctx.db.exec('UPDATE users SET is_active = 0 WHERE id = 4');
  assert.equal((await api.call('GET', '/auth/me', { cookie })).status, 401);
  // Bon mot de passe : message « compte désactivé » ; mauvais mot de passe : message habituel (rien n'est révélé).
  const disabled = await api.call('POST', '/auth/login', { body: { email: 'daniel@kitpulse.local', password: 'KitPulse-dev-2026' } });
  assert.deepEqual([disabled.status, disabled.json.error.code], [403, 'ACCOUNT_DISABLED']);
  assert.equal(disabled.cookie, '');
  const wrong = await api.call('POST', '/auth/login', { body: { email: 'daniel@kitpulse.local', password: 'mauvais-mot-de-passe' } });
  assert.deepEqual([wrong.status, wrong.json.error.code], [401, 'BAD_CREDENTIALS']);
});
test('blocage apres 8 echecs', async (t) => {
  const api = await startTestApi(); t.after(() => api.close());
  const bad = () => api.call('POST', '/auth/login', { body: { email: 'daniel@kitpulse.local', password: 'mauvais' } });
  for (let i = 0; i < 8; i++) assert.equal((await bad()).status, 401);
  assert.equal((await bad()).status, 429);
});
test('session expiree refusee', async (t) => {
  const api = await startTestApi(); t.after(() => api.close());
  const cookie = await api.login('daniel');
  api.setClock('2026-11-26T06:00:00.000Z');
  assert.equal((await api.call('GET', '/auth/me', { cookie })).status, 401);
});

test('App mobile : session de 90 jours prolongée à chaque utilisation ; web : 12 h', async () => {
  const { startTestApi } = await import('../../testing.ts');
  const { SEED_PASSWORD } = await import('../../../../../db/seed/10_users.ts');
  const api = await startTestApi();
  try {
    const mobile = { 'x-kitpulse-client': 'mobile' };
    const body = { email: 'daniel@kitpulse.local', password: SEED_PASSWORD };
    const web = (await api.call('POST', '/auth/login', { body })).cookie;
    const app = (await api.call('POST', '/auth/login', { body, headers: mobile })).cookie;
    const at = (iso: string) => api.setClock(iso);
    // 13 h plus tard : le web est déconnecté, l'app non.
    at('2026-11-25T19:00:00.000Z');
    assert.equal((await api.call('GET', '/auth/me', { cookie: web })).status, 401);
    assert.equal((await api.call('GET', '/auth/me', { cookie: app, headers: mobile })).status, 200);
    // Utilisée régulièrement, l'app reste connectée bien au-delà de 90 jours après la connexion.
    for (const day of ['2027-01-20', '2027-04-10', '2027-06-30']) {
      at(`${day}T07:00:00.000Z`);
      assert.equal((await api.call('GET', '/auth/me', { cookie: app, headers: mobile })).status, 200, day);
    }
    // Sans utilisation pendant plus de 90 jours : reconnexion demandée.
    at('2027-10-15T07:00:00.000Z');
    assert.equal((await api.call('GET', '/auth/me', { cookie: app, headers: mobile })).status, 401);
    // La déconnexion coupe tout de suite.
    const again = (await api.call('POST', '/auth/login', { body, headers: mobile })).cookie;
    await api.call('POST', '/auth/logout', { cookie: again, headers: mobile });
    assert.equal((await api.call('GET', '/auth/me', { cookie: again, headers: mobile })).status, 401);
  } finally { await api.close(); }
});
