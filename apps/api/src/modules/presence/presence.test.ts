import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { startTestApi } from '../../testing.ts';

// Photos d'arrivee ecrites dans un dossier temporaire ; plus petit JPEG valide (FF D8 FF D9).
const PHOTOS_DIR = mkdtempSync(join(tmpdir(), 'kp-photos-'));
const PHOTO = 'data:image/jpeg;base64,/9j/2Q==';

/** Pointage web minimal (sans appareil ni position) : defi puis /web-punch. */
async function setup() {
  const api = await startTestApi({ PHOTOS_DIR });
  const cookie = await api.login('daniel');
  async function punch(type: 'IN' | 'OUT', who = cookie, withPhoto = true) {
    const ch = await api.call('POST', '/presence/challenge', { cookie: who, body: { type } });
    if (ch.status !== 200) return ch;
    return api.call('POST', '/presence/web-punch', { cookie: who, body: { type, nonce: ch.json.nonce, deviceKeyId: null, deviceSignature: null, fingerprint: null, privateMode: false, geo: null, geoError: 'DENIED', photo: type === 'IN' && withPhoto ? PHOTO : null, livenessFrames: [] } });
  }
  return { api, cookie, punch };
}

test('defi a usage unique : le rejeu est refuse ; ordre entree puis sortie impose', async (t) => {
  const s = await setup(); t.after(() => s.api.close());
  assert.equal((await s.api.call('POST', '/presence/challenge', { cookie: s.cookie, body: { type: 'OUT' } })).status, 409);
  const ch = (await s.api.call('POST', '/presence/challenge', { cookie: s.cookie, body: { type: 'IN' } })).json;
  const body = { type: 'IN', nonce: ch.nonce, deviceKeyId: null, deviceSignature: null, fingerprint: null, privateMode: false, geo: null, geoError: 'DENIED', photo: PHOTO, livenessFrames: [] };
  assert.equal((await s.api.call('POST', '/presence/web-punch', { cookie: s.cookie, body })).status, 201);
  assert.notEqual((await s.api.call('POST', '/presence/web-punch', { cookie: s.cookie, body })).status, 201);
});

test('PRES-006 : arrivee sans photo refusee ; avec photo en attente, comptee, validee par les RH', async (t) => {
  const s = await setup(); t.after(() => s.api.close());
  assert.equal((await s.punch('IN', s.cookie, false)).json.error.code, 'PHOTO_REQUIRED');
  const a = await s.punch('IN');
  assert.equal(a.status, 201); assert.equal(a.json.reviewStatus, 'PENDING');
  // La journee compte deja, avec l'etiquette a valider.
  const day = (await s.api.call('GET', '/attendance/me?from=2026-11-25&to=2026-11-25', { cookie: s.cookie })).json[0];
  assert.deepEqual([day.status, day.arrivalPending], ['PRESENT', true]);
  // La sortie reste simple (sans photo, validee d'office).
  assert.equal((await s.punch('OUT')).json.reviewStatus, 'APPROVED');
  const rh = await s.api.login('rh');
  assert.equal((await s.api.call('GET', '/presence/reviews', { cookie: s.cookie })).status, 403);
  const list = (await s.api.call('GET', '/presence/reviews', { cookie: rh })).json;
  assert.deepEqual([list[0].punchId, list[0].hasPhoto, list[0].reviewStatus], [a.json.id, true, 'PENDING']);
  const photo = await fetch(`${s.api.base}/presence/reviews/${a.json.id}/photo`, { headers: { cookie: rh, 'x-kitpulse': '1' } });
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.equal((await s.api.call('POST', `/presence/reviews/${a.json.id}`, { cookie: rh, body: { status: 'APPROVED' } })).json.reviewStatus, 'APPROVED');
  assert.equal((await s.api.call('POST', `/presence/reviews/${a.json.id}`, { cookie: rh, body: { status: 'REJECTED', note: 'x' } })).status, 409);
  const after = (await s.api.call('GET', '/attendance/me?from=2026-11-25&to=2026-11-25', { cookie: s.cookie })).json[0];
  assert.equal(after.arrivalPending, false);
});

test('PRES-006 : refus = arrivee annulee, motif obligatoire, jamais sa propre arrivee, photo supprimee apres 7 jours', async (t) => {
  const s = await setup(); t.after(() => s.api.close());
  const a = await s.punch('IN');
  const rh = await s.api.login('rh');
  assert.equal((await s.api.call('POST', `/presence/reviews/${a.json.id}`, { cookie: rh, body: { status: 'REJECTED' } })).status, 400);
  const no = await s.api.call('POST', `/presence/reviews/${a.json.id}`, { cookie: rh, body: { status: 'REJECTED', note: 'Ce n est pas Daniel sur la photo' } });
  assert.deepEqual([no.json.reviewStatus, no.json.reviewNote], ['REJECTED', 'Ce n est pas Daniel sur la photo']);
  // Annulee partout : la journee n'a plus d'arrivee, et la personne peut repointer.
  const day = (await s.api.call('GET', '/attendance/me?from=2026-11-25&to=2026-11-25', { cookie: s.cookie })).json[0];
  assert.equal(day.firstIn, null);
  assert.equal((await s.api.call('GET', '/presence/me/today', { cookie: s.cookie })).json.next, 'IN');
  assert.equal((await s.punch('IN')).status, 201);
  // La RH ne valide pas sa propre arrivee (droit verifie meme pour elle).
  const own = s.api.ctx.db.prepare("INSERT INTO punches (user_id, type, at, work_date, simulated, source, created_by, review_status) VALUES (2,'IN','2026-11-25T06:00:00.000Z','2026-11-25',0,'AGENT',2,'PENDING')").run();
  assert.equal((await s.api.call('POST', `/presence/reviews/${Number(own.lastInsertRowid)}`, { cookie: rh, body: { status: 'APPROVED' } })).status, 403);
  // Retention : 8 jours plus tard, la photo est supprimee au prochain passage.
  s.api.setClock('2026-12-03T06:00:00.000Z');
  const { default: presenceModule } = await import('./index.ts');
  presenceModule(s.api.ctx);
  const row = s.api.ctx.db.prepare('SELECT photo_file FROM punches WHERE id = ?').get(a.json.id) as { photo_file: string | null };
  assert.equal(row.photo_file, null);
});
