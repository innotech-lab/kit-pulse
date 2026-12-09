import test from 'node:test';
import assert from 'node:assert/strict';
import { describeError } from '@kit-pulse/contracts';
import { startTestApi } from '../../testing.ts';

test('ERR-01 : chaque erreur a une reference, retrouvee dans le journal ; echecs reseau signales par l appareil', async () => {
  const api = await startTestApi();
  try {
    const member = await api.login('daniel'), admin = await api.login('admin');
    const refused = await api.call('GET', '/users', { cookie: member }); // 403 : droits insuffisants
    const ref = refused.json.error.ref as string;
    assert.match(ref, /^[A-Z2-9]{6}$/);
    const found = await api.call('GET', `/errors?ref=${ref}`, { cookie: admin });
    assert.deepEqual([found.json.length, found.json[0].status, found.json[0].path, found.json[0].source, found.json[0].user_id], [1, 403, '/api/users', 'server', 4]);
    // Echec reseau : le serveur n'a rien vu, l'appareil le signale au retour de la connexion.
    await api.call('POST', '/errors/client', { cookie: member, body: { reports: [{ ref: 'L-ABC234', at: '2026-12-08T08:31:00.000Z', code: 'OFFLINE', status: 0, method: 'POST', path: '/presence/web-punch', message: 'Serveur injoignable.' }] } });
    const offline = await api.call('GET', '/errors?ref=L-ABC234', { cookie: admin });
    assert.deepEqual([offline.json[0].source, offline.json[0].code, offline.json[0].user_id], ['web', 'OFFLINE', 4]);
    assert.equal((await api.call('GET', '/errors', { cookie: member })).status, 403);
    // Ligne affichee dans la fenetre d'erreur
    const view = describeError({ code: 'OFFLINE', status: 0, message: 'x', ref: 'L-ABC234', method: 'POST', path: '/presence/punch', at: '2026-12-08T08:31:05.000Z' });
    assert.equal(view.reference, 'Réf. L-ABC234 · OFFLINE · POST /presence/punch · 10:31:05');
    assert.equal(describeError({ code: 'LOCAL', status: -1, message: 'Champ vide' }).reference, null);
  } finally { await api.close(); }
});

test('photo de pointage de 300 Ko acceptee par le serveur (plus de « Requete invalide » sur les bons appareils photo)', async () => {
  const api = await startTestApi();
  try {
    const member = await api.login('daniel');
    const big = `data:image/jpeg;base64,${'A'.repeat(300_000)}`;
    for (const path of ['/presence/face-check', '/presence/web-punch']) {
      const r = await api.call('POST', path, { cookie: member, body: { type: 'IN', photo: big, livenessFrames: [big.slice(0, 150_000)] } });
      assert.notEqual(r.json?.error?.code, 'BAD_REQUEST', `${path} : corps refuse par sa taille`);
      assert.notEqual(r.status, 413);
    }
  } finally { await api.close(); }
});
