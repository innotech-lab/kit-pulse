import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startTestApi } from '../../testing.ts';
import { stopEngine } from '../../face/engine.ts';

after(() => stopEngine());

test('V2-L4 : consentement, absence de visage, suppression et desactivation', { timeout: 120_000 }, async () => {
  const api = await startTestApi();
  try {
    const admin = await api.login('admin'), rh = await api.login('rh'), member = await api.login('stany');
    const path = '/users/4/face';
    assert.deepEqual((await api.call('GET', path, { cookie: rh })).json, { enrolled: false, enrolledAt: null, enrolledBy: null, samples: 0 });
    assert.equal((await api.call('GET', path, { cookie: member })).status, 403);
    assert.equal((await api.call('GET', '/users/9999/face', { cookie: admin })).status, 404);
    const jpeg: { encode: (image: { data: Buffer; width: number; height: number }, quality: number) => { data: Buffer } } = createRequire(import.meta.url)('jpeg-js');
    const blank = `data:image/jpeg;base64,${jpeg.encode({ data: Buffer.alloc(320 * 240 * 4, 128), width: 320, height: 240 }, 80).data.toString('base64')}`;
    assert.equal((await api.call('POST', path, { cookie: admin, body: { photos: [blank, blank, blank], consent: false } })).status, 400);
    assert.equal((await api.call('POST', path, { cookie: member, body: { photos: [blank, blank, blank], consent: true } })).status, 403);
    const noFace = await api.call('POST', path, { cookie: admin, body: { photos: [blank, blank, blank], consent: true } });
    assert.equal(noFace.status, 400); assert.equal(noFace.json.error.code, 'NOT_ENOUGH_FACES');
    const insert = api.ctx.db.prepare("INSERT INTO face_templates (user_id, embedding, model, samples, consent_at, enrolled_by, created_at) VALUES (4, ?, 'test', 3, ?, 1, ?)");
    const timestamp = api.ctx.now().toISOString(); insert.run(Buffer.alloc(512), timestamp, timestamp);
    const state = (await api.call('GET', path, { cookie: rh })).json;
    assert.deepEqual([state.enrolled, state.enrolledBy, state.samples], [true, 'Admin Demo', 3]);
    assert.equal((await api.call('DELETE', path, { cookie: member })).status, 403);
    assert.equal((await api.call('DELETE', path, { cookie: admin })).status, 204);
    assert.ok(api.ctx.db.prepare("SELECT id FROM audit_log WHERE action = 'FACE_DELETE'").get());
    insert.run(Buffer.alloc(512), timestamp, timestamp);
    assert.equal((await api.call('POST', '/users/4/deactivate', { cookie: admin })).status, 200);
    assert.equal((await api.call('GET', path, { cookie: admin })).json.enrolled, false);
    assert.equal((await api.call('POST', path, { cookie: admin, body: { photos: [blank, blank, blank], consent: true } })).status, 400);
  } finally { await api.close(); }
});

test('USER-006 : domaine partage et modification reservee aux administrateurs', async () => {
  const api = await startTestApi();
  try {
    const admin = await api.login('admin'), member = await api.login('stany');
    assert.equal((await api.call('GET', '/users/email-domain', { cookie: member })).json.domain, 'kit-hub.com');
    assert.equal((await api.call('PUT', '/users/email-domain', { cookie: member, body: { domain: 'exemple.org' } })).status, 403);
    assert.equal((await api.call('PUT', '/users/email-domain', { cookie: admin, body: { domain: 'pas un domaine' } })).status, 400);
    assert.equal((await api.call('PUT', '/users/email-domain', { cookie: admin, body: { domain: ' Exemple.ORG ' } })).json.domain, 'exemple.org');
    assert.equal((await api.call('GET', '/users/email-domain', { cookie: member })).json.domain, 'exemple.org');
    assert.ok(api.ctx.db.prepare("SELECT id FROM audit_log WHERE action = 'EMAIL_DOMAIN_SET'").get());
  } finally { await api.close(); }
});

test('creation sans badge : prochain identifiant attribue', async () => {
  const api = await startTestApi();
  try {
    const admin = await api.login('admin');
    const created = await api.call('POST', '/users', { cookie: admin, body: { email: 'nouveau@kit-hub.com', fullName: 'Nouveau', role: 'MEMBER', password: 'Mot-de-passe-1' } });
    assert.equal(created.status, 201);
    assert.equal(created.json.badgeId, 'KH-011');
  } finally { await api.close(); }
});

test('USER-001 a 005 : creation, doublons 409, modification, desactivation coupe les sessions', async () => {
  const api = await startTestApi();
  try {
    const admin = await api.login('admin'), member = await api.login('stany');
    assert.equal((await api.call('GET', '/users/directory', { cookie: member })).status, 200);
    assert.equal((await api.call('GET', '/users', { cookie: member })).status, 403);
    const body = { badgeId: 'KH-099', email: 'nouveau@kitpulse.local', fullName: 'Nouveau', role: 'MEMBER', jobTitle: null, password: 'Mot-de-passe-1' };
    const created = await api.call('POST', '/users', { cookie: admin, body });
    assert.deepEqual([created.status, created.json.badgeId], [201, 'KH-099']);
    assert.equal((await api.call('POST', '/users', { cookie: admin, body: { ...body, email: 'autre@kitpulse.local' } })).status, 409);
    assert.equal((await api.call('POST', '/users', { cookie: member, body })).status, 403);
    const upd = await api.call('PATCH', `/users/${created.json.id}`, { cookie: admin, body: { badgeId: 'KH-100' } });
    assert.equal(upd.json.badgeId, 'KH-100');
    assert.equal((await api.call('POST', '/users/1/deactivate', { cookie: admin })).status, 400);
    assert.equal((await api.call('POST', '/users/6/deactivate', { cookie: admin })).json.isActive, false);
    assert.equal((await api.call('GET', '/users/directory', { cookie: member })).status, 401);
    assert.equal((await api.call('POST', '/users/6/activate', { cookie: admin })).json.isActive, true);
  } finally { await api.close(); }
});
