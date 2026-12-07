import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestApi } from '../../testing.ts';

const PHOTO = 'data:image/jpeg;base64,/9j/2Q==';
const KITHUB = { lat: -3.3822, lng: 29.3644 }; // coordonnees de test
function browserKey() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return { pub: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), sign: (m: string) => sign('sha256', Buffer.from(m), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') };
}

async function setup() {
  const api = await startTestApi({ PHOTOS_DIR: mkdtempSync(join(tmpdir(), 'kp-web-')), DEV_AUTO_APPROVE_DEVICES: 'true' });
  const admin = await api.login('admin');
  await api.call('PUT', '/attendance/site', { cookie: admin, body: { ...KITHUB, radiusM: 100 } });
  /** Pointe comme le navigateur : defi, enregistrement de l'appareil, signature, lieu, photo. */
  async function punch(cookie: string, type: 'IN' | 'OUT', key: ReturnType<typeof browserKey> | null, geo: { lat: number; lng: number; accuracy: number } | null, extra: Record<string, unknown> = {}) {
    const { nonce } = (await api.call('POST', '/presence/challenge', { cookie, body: { type } })).json;
    let deviceKeyId = null, deviceSignature = null;
    if (key) {
      deviceKeyId = (await api.call('POST', '/devices/web/register', { cookie, body: { publicKey: key.pub, label: 'Appareil de test', fingerprint: null } })).json.keyId;
      deviceSignature = key.sign(nonce);
    }
    return api.call('POST', '/presence/web-punch', { cookie, body: { type, nonce, deviceKeyId, deviceSignature, fingerprint: null, privateMode: false, geo, geoError: geo ? null : 'DENIED', photo: type === 'IN' ? PHOTO : null, livenessFrames: [], ...extra } });
  }
  return { api, admin, punch };
}

test('V2-L2 : arrivee web en attente avec ses indices (appareil, lieu, visage), sortie simple', async (t) => {
  const { api, punch } = await setup(); t.after(() => api.close());
  const daniel = await api.login('daniel'), rh = await api.login('rh');
  const key = browserKey();
  // Arrivee sans photo : refusee.
  const { nonce } = (await api.call('POST', '/presence/challenge', { cookie: daniel, body: { type: 'IN' } })).json;
  assert.equal((await api.call('POST', '/presence/web-punch', { cookie: daniel, body: { type: 'IN', nonce, deviceKeyId: null, deviceSignature: null, geo: null } })).json.error.code, 'PHOTO_REQUIRED');
  // Arrivee depuis son appareil, dans le KiT Hub (a 40 m, precision 30 m).
  const a = await punch(daniel, 'IN', key, { lat: KITHUB.lat + 0.00036, lng: KITHUB.lng, accuracy: 30 });
  assert.deepEqual([a.status, a.json.reviewStatus], [201, 'PENDING']);
  const sig = (await api.call('GET', `/presence/reviews/${a.json.id}/signals`, { cookie: rh })).json;
  assert.equal(sig.device.verdict, 'OWN');
  assert.equal(sig.geo.verdict, 'INSIDE');
  assert.ok(sig.geo.distanceM >= 35 && sig.geo.distanceM <= 45);
  assert.equal(sig.face.verdict, 'NO_TEMPLATE');
  assert.equal(sig.highConfidence, false);
  // La RH est notifiee de l'arrivee a valider.
  assert.ok((await api.call('GET', '/notifications', { cookie: rh })).json.items.some((n: { kind: string }) => n.kind === 'ARRIVAL_TO_REVIEW'));
  // Sortie : sans photo, validee d'office.
  const o = await punch(daniel, 'OUT', key, { ...KITHUB, accuracy: 20 });
  assert.deepEqual([o.status, o.json.reviewStatus], [201, 'APPROVED']);
});

test('V2-L2 : appareil d un collegue nomme et notifie', async (t) => {
  const { api, punch } = await setup(); t.after(() => api.close());
  const daniel = await api.login('daniel'), stany = await api.login('stany'), rh = await api.login('rh');
  const danielPhone = browserKey();
  await api.call('POST', '/devices/web/register', { cookie: daniel, body: { publicKey: danielPhone.pub, label: 'Téléphone de Daniel', fingerprint: null } });
  // Stany pointe au KiT Hub avec le telephone de Daniel.
  const a = await punch(stany, 'IN', danielPhone, { ...KITHUB, accuracy: 15 });
  assert.equal(a.status, 201);
  const sig = (await api.call('GET', `/presence/reviews/${a.json.id}/signals`, { cookie: rh })).json;
  assert.deepEqual([sig.device.verdict, sig.device.otherUserName, sig.geo.verdict], ['OTHER', 'Daniel', 'INSIDE']);
  const rhNotes = (await api.call('GET', '/notifications', { cookie: rh })).json.items as { kind: string; title: string }[];
  assert.ok(rhNotes.some((n) => n.kind === 'DEVICE_USED_BY_OTHER' && n.title.includes('Stany') && n.title.includes('Daniel')));
  const danielNotes = (await api.call('GET', '/notifications', { cookie: daniel })).json.items as { kind: string }[];
  assert.ok(danielNotes.some((n) => n.kind === 'DEVICE_USED_BY_OTHER'));
});

test('On ne pointe que depuis le KiT Hub : hors zone, sans position ou position trop vague = refuse', async (t) => {
  const { api, punch } = await setup(); t.after(() => api.close());
  const daniel = await api.login('daniel'), coord = await api.login('coordination');
  const key = browserKey();
  // Arrivee a 2 km : refusee, rien n'est enregistre.
  const far = await punch(daniel, 'IN', key, { lat: KITHUB.lat + 0.018, lng: KITHUB.lng, accuracy: 15 });
  assert.equal(far.status, 403); assert.equal(far.json.error.code, 'OUT_OF_SITE');
  assert.match(far.json.error.message, /2,0 km/);
  // Position refusee par le navigateur ou le telephone : refuse.
  const denied = await punch(coord, 'IN', null, null);
  assert.equal(denied.status, 403); assert.equal(denied.json.error.code, 'GEO_REQUIRED');
  // Position trop vague (PC localise « a 5 km pres ») : refuse meme si le cercle touche le KiT Hub.
  const vague = await punch(daniel, 'IN', key, { lat: KITHUB.lat + 0.018, lng: KITHUB.lng, accuracy: 5000 });
  assert.equal(vague.json.error.code, 'GEO_IMPRECISE');
  assert.equal((await api.call('GET', '/presence/me/today', { cookie: daniel })).json.punches.length, 0);
  // Arrivee sur place, puis depart en chemin vers la maison : depart refuse, la journee reste ouverte.
  assert.equal((await punch(daniel, 'IN', key, { ...KITHUB, accuracy: 20 })).status, 201);
  const home = await punch(daniel, 'OUT', key, { lat: KITHUB.lat + 0.03, lng: KITHUB.lng, accuracy: 10 });
  assert.equal(home.status, 403); assert.equal(home.json.error.code, 'OUT_OF_SITE');
  assert.match(home.json.error.message, /RH/);
  assert.equal((await api.call('GET', '/presence/me/today', { cookie: daniel })).json.next, 'OUT');
  // Le refus est trace dans le journal.
  const refused = api.ctx.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'WEB_PUNCH_REFUSED_SITE'").get() as { n: number };
  assert.equal(refused.n, 4);
});

test('Retour apres un depart : sans photo, valide d office, sans notification RH ; le retard reste celui de la premiere arrivee', async (t) => {
  const { api, punch } = await setup(); t.after(() => api.close());
  const daniel = await api.login('daniel'), rh = await api.login('rh');
  const key = browserKey();
  const first = await punch(daniel, 'IN', key, { ...KITHUB, accuracy: 20 });
  assert.equal(first.json.reviewStatus, 'PENDING');
  assert.equal((await punch(daniel, 'OUT', key, { ...KITHUB, accuracy: 20 })).status, 201);
  const before = (await api.call('GET', '/notifications', { cookie: rh })).json.items.length;
  const back = await punch(daniel, 'IN', key, { ...KITHUB, accuracy: 20 }, { photo: null });
  assert.deepEqual([back.status, back.json.reviewStatus], [201, 'APPROVED']);
  assert.equal((await api.call('GET', '/notifications', { cookie: rh })).json.items.length, before);
  // La premiere arrivee reste la reference de la journee (et toujours a valider).
  const day = (await api.call('GET', '/attendance/me?from=2026-11-25&to=2026-11-25', { cookie: daniel })).json[0];
  assert.deepEqual([day.firstIn, day.arrivalPending], [first.json.at, true]);
});

test('Pointage hors ligne : signé par son téléphone, heure GPS, au KiT Hub, validé par les RH, reçu une seule fois', async (t) => {
  const { offlinePunchPayload } = await import('@kit-pulse/contracts');
  const { api } = await setup(); t.after(() => api.close());
  const daniel = await api.login('daniel'), rh = await api.login('rh');
  const key = browserKey();
  const keyId = (await api.call('POST', '/devices/web/register', { cookie: daniel, body: { publicKey: key.pub, label: 'Téléphone de Daniel', fingerprint: null } })).json.keyId;
  const offline = (type: 'IN' | 'OUT', id: string, deviceAt: string, gpsAt: string | null, geo: { lat: number; lng: number; accuracy: number } | null, signer = key, extra: Record<string, unknown> = {}) => {
    const body = { offlineId: id, type, deviceAt, gpsAt, geo, geoError: geo ? null : 'UNAVAILABLE', deviceKeyId: keyId, photo: type === 'IN' ? PHOTO : null, livenessFrames: [], ...extra };
    return api.call('POST', '/presence/offline-punch', { cookie: daniel, body: { ...body, deviceSignature: signer.sign(offlinePunchPayload(body)) } });
  };
  // Coupure le matin : arrivée à 08:05 (heure GPS), envoyée à 10:00 au retour du réseau. Horloge du téléphone en retard d'1 h.
  api.setClock('2026-11-25T08:00:00.000Z');
  const a = await offline('IN', 'offline-0001-aaaa-bbbb', '2026-11-25T05:05:00.000Z', '2026-11-25T06:05:00.000Z', { ...KITHUB, accuracy: 15 });
  assert.equal(a.status, 201);
  assert.equal(a.json.at, '2026-11-25T06:05:00.000Z', 'l’heure GPS est retenue, pas celle du téléphone');
  assert.equal(a.json.reviewStatus, 'PENDING');
  // Renvoyé (pas de réponse reçue) : le même pointage, pas de doublon.
  const again = await offline('IN', 'offline-0001-aaaa-bbbb', '2026-11-25T05:05:00.000Z', '2026-11-25T06:05:00.000Z', { ...KITHUB, accuracy: 15 });
  assert.equal(again.status, 200); assert.equal(again.json.id, a.json.id);
  // Les RH le voient « hors ligne », avec les trois heures, et une notification qui signale l'écart d'horloge.
  const review = (await api.call('GET', '/presence/reviews', { cookie: rh })).json.find((r: { punchId: number }) => r.punchId === a.json.id);
  assert.deepEqual([review.offline, review.type, review.gpsAt, review.deviceAt, review.receivedAt], [true, 'IN', '2026-11-25T06:05:00.000Z', '2026-11-25T05:05:00.000Z', '2026-11-25T08:00:00.000Z']);
  const notes = (await api.call('GET', '/notifications', { cookie: rh })).json.items as { title: string; body: string }[];
  assert.ok(notes.some((n) => n.title.includes('hors ligne') && n.body.includes('60 min')));
  // Départ hors ligne loin du KiT Hub : refusé comme en ligne.
  api.setClock('2026-11-25T17:00:00.000Z');
  const far = await offline('OUT', 'offline-0002-aaaa-bbbb', '2026-11-25T15:30:00.000Z', '2026-11-25T15:30:00.000Z', { lat: KITHUB.lat + 0.03, lng: KITHUB.lng, accuracy: 10 });
  assert.equal(far.json.error.code, 'OUT_OF_SITE');
  // Signature d'un autre appareil, ou contenu modifié après signature : refusé.
  const forged = await offline('OUT', 'offline-0003-aaaa-bbbb', '2026-11-25T15:00:00.000Z', null, { ...KITHUB, accuracy: 10 }, browserKey());
  assert.equal(forged.json.error.code, 'DEVICE_REQUIRED');
  // Heure dans le futur ou trop vieille : refusée.
  assert.equal((await offline('OUT', 'offline-0004-aaaa-bbbb', '2026-11-25T18:00:00.000Z', null, { ...KITHUB, accuracy: 10 })).json.error.code, 'OFFLINE_FUTURE');
  assert.equal((await offline('OUT', 'offline-0005-aaaa-bbbb', '2026-11-21T15:00:00.000Z', null, { ...KITHUB, accuracy: 10 })).json.error.code, 'OFFLINE_TOO_OLD');
  // Départ hors ligne au KiT Hub : accepté, à valider ; les RH peuvent le valider.
  const out = await offline('OUT', 'offline-0006-aaaa-bbbb', '2026-11-25T15:10:00.000Z', '2026-11-25T15:10:00.000Z', { ...KITHUB, accuracy: 12 });
  assert.equal(out.status, 201); assert.equal(out.json.reviewStatus, 'PENDING');
  assert.equal((await api.call('POST', `/presence/reviews/${out.json.id}`, { cookie: rh, body: { status: 'APPROVED', note: null } })).status, 200);
  // Un pointage hors ligne qui ne suit pas l'ordre de la journée : refusé.
  assert.equal((await offline('OUT', 'offline-0007-aaaa-bbbb', '2026-11-25T15:20:00.000Z', null, { ...KITHUB, accuracy: 12 })).json.error.code, 'WRONG_ORDER');
});

test('Navigation privée sur le téléphone d’un collègue : nouvelle clé, mais même machine → « ressemble à l’appareil de… »', async (t) => {
  const { api } = await setup(); t.after(() => api.close());
  const daniel = await api.login('daniel'), stany = await api.login('stany'), rh = await api.login('rh'), admin = await api.login('admin');
  const FP = 'ab12cd34ef56ab12cd34ef56ab12cd34';
  // Le téléphone de Daniel, enregistré depuis longtemps.
  const danielKey = browserKey();
  await api.call('POST', '/devices/web/register', { cookie: daniel, body: { publicKey: danielKey.pub, label: 'Téléphone de Daniel', fingerprint: FP } });
  api.setClock('2026-11-25T06:30:00.000Z');
  // Stany s'y connecte en navigation privée : le navigateur repart de zéro, nouvelle clé enregistrée au nom de Stany.
  const privateKey = browserKey();
  const keyId = (await api.call('POST', '/devices/web/register', { cookie: stany, body: { publicKey: privateKey.pub, label: 'Téléphone Android de Stany', fingerprint: FP } })).json.keyId;
  const adminNotes = (await api.call('GET', '/notifications', { cookie: admin })).json.items as { title: string }[];
  assert.ok(adminNotes.some((n) => n.title.includes('Stany') && n.title.includes('Daniel')), 'les admins sont prévenus dès l’enregistrement');
  const { nonce } = (await api.call('POST', '/presence/challenge', { cookie: stany, body: { type: 'IN' } })).json;
  const p = await api.call('POST', '/presence/web-punch', { cookie: stany, body: { type: 'IN', nonce, deviceKeyId: keyId, deviceSignature: privateKey.sign(nonce), fingerprint: FP, privateMode: null, geo: { ...KITHUB, accuracy: 15 }, geoError: null, photo: PHOTO, livenessFrames: [] } });
  assert.equal(p.status, 201);
  const sig = (await api.call('GET', `/presence/reviews/${p.json.id}/signals`, { cookie: rh })).json;
  assert.deepEqual([sig.device.verdict, sig.device.otherUserName, sig.highConfidence], ['LIKE_OTHER', 'Daniel', false]);
  // Daniel, lui, pointe normalement depuis son propre téléphone : rien à signaler.
  const n2 = (await api.call('POST', '/presence/challenge', { cookie: daniel, body: { type: 'IN' } })).json.nonce;
  const kd = (await api.call('POST', '/devices/web/register', { cookie: daniel, body: { publicKey: danielKey.pub, label: 'Téléphone de Daniel', fingerprint: FP } })).json.keyId;
  const d = await api.call('POST', '/presence/web-punch', { cookie: daniel, body: { type: 'IN', nonce: n2, deviceKeyId: kd, deviceSignature: danielKey.sign(n2), fingerprint: FP, privateMode: false, geo: { ...KITHUB, accuracy: 15 }, geoError: null, photo: PHOTO, livenessFrames: [] } });
  const sigD = (await api.call('GET', `/presence/reviews/${d.json.id}/signals`, { cookie: rh })).json;
  assert.equal(sigD.device.verdict, 'OWN');
});
