import test from 'node:test';
import assert from 'node:assert/strict';
import { FACE_CONSENT_VERSION } from '@kit-pulse/contracts';
import { startTestApi } from '../../testing.ts';

test('Visage autonome : consentement exige, validation RH, refus avec motif, retrait du consentement', async () => {
  const api = await startTestApi();
  try {
    const daniel = await api.login('daniel'), rh = await api.login('rh'), stany = await api.login('stany');
    const id = (api.ctx.db.prepare("SELECT id FROM users WHERE email LIKE 'daniel%'").get() as { id: number }).id;
    const me = async () => (await api.call('GET', '/users/me/face', { cookie: daniel })).json;
    assert.deepEqual([(await me()).enrolled, (await me()).request], [false, null]);
    // Sans la bonne version de la lettre : refusé.
    const blank = 'data:image/jpeg;base64,/9j/4AAQ';
    assert.equal((await api.call('POST', '/users/me/face', { cookie: daniel, body: { photos: [blank, blank, blank], consentVersion: 'ancienne' } })).status, 400);
    // Une demande en attente (empreinte déjà calculée) : seuls RH et admin la voient et la traitent.
    const rid = Number(api.ctx.db.prepare("INSERT INTO face_requests (user_id, embedding, model, samples, consent_version, consent_at, photo_count, created_at) VALUES (?, ?, 'test', 3, ?, '2026-12-01T08:00:00Z', 0, '2026-12-01T08:00:00Z')")
      .run(id, Buffer.from(new Float32Array(128).buffer), FACE_CONSENT_VERSION).lastInsertRowid);
    assert.equal((await api.call('GET', '/users/face/requests', { cookie: stany })).status, 403);
    assert.deepEqual((await api.call('GET', '/users/face/requests', { cookie: rh })).json.map((r: { id: number }) => r.id), [rid]);
    assert.equal((await me()).request.status, 'PENDING');
    // Refus sans motif : refusé ; avec motif : la personne est notifiée.
    assert.equal((await api.call('POST', `/users/face/requests/${rid}`, { cookie: rh, body: { status: 'REJECTED' } })).status, 400);
    assert.equal((await api.call('POST', `/users/face/requests/${rid}`, { cookie: rh, body: { status: 'REJECTED', note: 'Photos floues' } })).status, 204);
    assert.deepEqual([(await me()).enrolled, (await me()).request.status, (await me()).request.reviewNote], [false, 'REJECTED', 'Photos floues']);
    // Nouvelle demande validée : elle devient l'empreinte de reconnaissance.
    const rid2 = Number(api.ctx.db.prepare("INSERT INTO face_requests (user_id, embedding, model, samples, consent_version, consent_at, photo_count, created_at) VALUES (?, ?, 'test', 3, ?, '2026-12-01T09:00:00Z', 0, '2026-12-01T09:00:00Z')")
      .run(id, Buffer.from(new Float32Array(128).buffer), FACE_CONSENT_VERSION).lastInsertRowid);
    assert.equal((await api.call('POST', `/users/face/requests/${rid2}`, { cookie: rh, body: { status: 'APPROVED' } })).status, 204);
    assert.deepEqual([(await me()).enrolled, (await me()).consentVersion], [true, FACE_CONSENT_VERSION]);
    const kinds = ((await api.call('GET', '/notifications', { cookie: daniel })).json.items as { kind: string }[]).map((n) => n.kind);
    assert.equal(kinds.filter((k) => k === 'FACE_DECIDED').length, 2);
    // Retrait du consentement : plus d'empreinte.
    assert.equal((await api.call('DELETE', '/users/me/face', { cookie: daniel })).status, 204);
    assert.equal((await me()).enrolled, false);
  } finally { await api.close(); }
});

test('Visage autonome : invitation des personnes sans visage, jamais soi-même ni les admins', async () => {
  const api = await startTestApi();
  try {
    const rh = await api.login('rh'), daniel = await api.login('daniel');
    const invited = (await api.call('POST', '/users/face/invite', { cookie: rh })).json.invited as number;
    assert.ok(invited > 0);
    const items = (await api.call('GET', '/notifications', { cookie: daniel })).json.items as { kind: string; body: string }[];
    assert.ok(items.some((n) => n.kind === 'FACE_INVITE'));
    assert.equal((await api.call('POST', '/users/face/invite', { cookie: daniel })).status, 403);
  } finally { await api.close(); }
});
