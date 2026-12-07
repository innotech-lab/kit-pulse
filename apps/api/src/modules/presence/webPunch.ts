// V2-L2 : pointage sans agent. Indices : appareil (lot 1), lieu, photo, visage (lot 3). La RH valide toujours l'arrivee.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { offlinePunchPayload, type ArrivalSignals, type FaceVerdict, type OfflinePunchInput, type Punch, type PunchType, type User, type WebPunchInput } from '@kit-pulse/contracts';
import { ROOT, transaction } from '../../../../../db/lib.ts';
import { audit } from '../../core/audit.ts';
import type { Ctx } from '../../core/context.ts';
import { badRequest, conflict, HttpError } from '../../core/errors.ts';
import { notify, notifyRoles } from '../../core/notify.ts';
import { localParts } from '../../core/time.ts';
import { checkGeo, siteLocation, type GeoCheck } from '../attendance/site.ts';
import { checkDevice } from '../devices/webDevices.ts';
import { checkFace } from '../../face/engine.ts';

const MAX_PHOTO_BYTES = 300_000;
/** Au-delà, la position est trop vague pour prouver qu'on est au KiT Hub (un PC localisé « à 5 km près » serait accepté partout). */
export const MAX_GEO_ACCURACY_M = 150;

/**
 * On ne pointe QUE depuis le KiT Hub : arrivée, départ et retour. Sans cette règle, on pourrait pointer son départ en
 * rentrant chez soi (à 20:00) et gagner des heures sup. Un oubli se corrige par les RH (correction manuelle motivée).
 * Seule exception : la position du KiT Hub n'est pas encore réglée par l'administration (on ne bloque pas tout le monde).
 */
export function refuseOutsideSite(ctx: Ctx, type: PunchType, geo: GeoCheck): void {
  const site = siteLocation(ctx);
  if (site.lat === null || site.lng === null) return;
  const action = type === 'OUT' ? 'votre départ' : 'votre arrivée';
  const forgot = type === 'OUT' ? ' Départ oublié ? Demandez aux RH d’enregistrer votre heure réelle de départ.' : '';
  if (geo.verdict === 'DENIED') throw new HttpError(403, 'GEO_REQUIRED', `Autorisez la localisation pour pointer ${action} : elle vérifie que vous êtes au KiT Hub.`);
  // Cas le plus fréquent : PC Windows dont le service de localisation est coupé.
  if (geo.verdict === 'UNAVAILABLE') throw new HttpError(403, 'GEO_REQUIRED', 'Position introuvable. Sur un PC Windows : Paramètres › Confidentialité et sécurité › Localisation, activez « Services de localisation » et « Autoriser les applications de bureau », puis rechargez la page. Sur un téléphone : activez la localisation (GPS) et réessayez.');
  if (geo.accuracyM !== null && geo.accuracyM > MAX_GEO_ACCURACY_M) throw new HttpError(403, 'GEO_IMPRECISE', `Position trop imprécise (± ${geo.accuracyM} m). Activez le GPS ou le Wi-Fi, attendez quelques secondes et réessayez.`);
  if (geo.verdict === 'OUTSIDE') {
    const far = geo.distanceM === null ? '' : geo.distanceM < 1000 ? ` (à ${geo.distanceM} m)` : ` (à ${(geo.distanceM / 1000).toFixed(1).replace('.', ',')} km)`;
    throw new HttpError(403, 'OUT_OF_SITE', `Vous n’êtes pas au KiT Hub${far} : on pointe ${action} sur place.${forgot}`);
  }
}
export type FaceCheck = (ctx: Ctx, userId: number, photo: Buffer, liveness: Buffer[]) => Promise<{ verdict: FaceVerdict; score: number | null }>;
/** Reconnaissance faciale (lot 3) ; remplacable dans les tests. */
export let faceCheck: FaceCheck = checkFace;
export function setFaceCheck(fn: FaceCheck): void { faceCheck = fn; }

const jpegBytes = (dataUrl: string) => {
  const b = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  if (b.length > MAX_PHOTO_BYTES || b[0] !== 0xff || b[1] !== 0xd8) throw badRequest('PHOTO_INVALID', 'Photo illisible. Réessayez.');
  return b;
};

export async function webPunch(ctx: Ctx, user: User, input: WebPunchInput, ip: string | null): Promise<Punch> {
  const now = ctx.now(), at = now.toISOString();
  // 1. Defi a usage unique, lie a la personne, valable 60 s (anti-rejeu) ; le type vient du defi.
  const used = ctx.db.prepare('UPDATE punch_challenges SET used_at = ? WHERE nonce = ? AND user_id = ? AND used_at IS NULL AND expires_at > ? RETURNING type').get(at, input.nonce, user.id, at) as { type: PunchType } | undefined;
  if (!used) throw new HttpError(403, 'CHALLENGE_INVALID', 'Demande expirée ou déjà utilisée. Recommencez.');
  if (used.type !== input.type) throw badRequest('WRONG_TYPE', 'Le défi ne correspond pas à ce pointage.');
  const type = used.type;
  // 2. Photo obligatoire a l'arrivee (+ images du controle du vivant).
  // Retour (pause, course) : une arrivee valable existe deja aujourd'hui. Seule la PREMIERE arrivee du jour demande
  // la photo et la validation RH ; un retour se pointe comme un depart (appareil + position, sans photo ni notification).
  const today = localParts(now, ctx.config.timezone).date;
  const isReturn = type === 'IN' && !!ctx.db.prepare("SELECT 1 FROM punches WHERE user_id = ? AND work_date = ? AND type = 'IN' AND review_status != 'REJECTED'").get(user.id, today);
  const firstArrival = type === 'IN' && !isReturn;
  const photo = firstArrival && input.photo ? jpegBytes(input.photo) : null;
  if (firstArrival && !photo) throw badRequest('PHOTO_REQUIRED', 'Autorisez la webcam : une photo est demandée à l’arrivée.');
  const liveness = firstArrival ? input.livenessFrames.map(jpegBytes) : [];
  // 3. Indices : appareil, lieu, visage.
  const device = checkDevice(ctx, user.id, input.nonce, input.deviceKeyId, input.deviceSignature, input.fingerprint);
  const geo = checkGeo(ctx, input.geo, input.geoError);
  try { refuseOutsideSite(ctx, type, geo); }
  catch (e) { audit(ctx, user.id, 'WEB_PUNCH_REFUSED_SITE', 'punch', null, { type, geo: geo.verdict, distanceM: geo.distanceM, accuracyM: geo.accuracyM }); throw e; }
  const face = photo ? await faceCheck(ctx, user.id, photo, liveness) : { verdict: null, score: null };
  // 4. Enregistrement a l'heure du SERVEUR. Arrivee = en attente RH ; sortie = validee d'office.
  const punch = transaction(ctx.db, () => {
    const date = localParts(now, ctx.config.timezone).date;
    const last = ctx.db.prepare("SELECT type FROM punches WHERE user_id = ? AND work_date = ? AND review_status != 'REJECTED' ORDER BY at DESC, id DESC LIMIT 1").get(user.id, date) as { type: PunchType } | undefined;
    if ((last?.type === 'IN' ? 'OUT' : 'IN') !== type) throw conflict('WRONG_ORDER', type === 'IN' ? 'Arrivée déjà pointée.' : 'Pointez d’abord votre arrivée.');
    const review = firstArrival ? 'PENDING' : 'APPROVED';
    const r = ctx.db.prepare(`INSERT INTO punches (user_id, type, at, work_date, ip, simulated, source, created_by, review_status,
        web_device_id, device_verdict, device_other_user_id, private_mode, face_verdict, face_score, geo_verdict, geo_lat, geo_lng, geo_accuracy_m, geo_distance_m)
      VALUES (?,?,?,?,?,0,'AGENT',?,?, ?,?,?,?, ?,?, ?,?,?,?,?)`)
      .run(user.id, type, at, date, ip, user.id, review,
        device.deviceId, device.verdict, device.otherUserId, input.privateMode === null ? null : input.privateMode ? 1 : 0,
        face.verdict, face.score, geo.verdict, geo.lat, geo.lng, geo.accuracyM, geo.distanceM);
    const id = Number(r.lastInsertRowid);
    if (photo) {
      const dir = resolve(ROOT, ctx.config.photosDir);
      mkdirSync(dir, { recursive: true });
      writeFileSync(resolve(dir, `${id}.jpg`), photo);
      ctx.db.prepare('UPDATE punches SET photo_file = ? WHERE id = ?').run(`${id}.jpg`, id);
    }
    return { id, userId: user.id, type, at, workDate: date, networkId: null, source: 'AGENT' as const, simulated: false, reviewStatus: review as Punch['reviewStatus'], reviewNote: null };
  });
  audit(ctx, user.id, isReturn ? 'WEB_PUNCH_RETURN' : type === 'IN' ? 'WEB_PUNCH_IN' : 'WEB_PUNCH_OUT', 'punch', punch.id, { device: device.verdict, geo: geo.verdict, face: face.verdict });
  // 5. Notifications.
  const hhmm = localParts(now, ctx.config.timezone).time;
  if (firstArrival) notifyRoles(ctx, ['ADMIN', 'HR'], { kind: 'ARRIVAL_TO_REVIEW', title: `Arrivée de ${user.fullName} à ${hhmm}`, body: 'À valider', link: '#arrivees' }, user.id);
  if (device.verdict === 'OTHER' || device.verdict === 'LIKE_OTHER') {
    const other = (ctx.db.prepare('SELECT full_name FROM users WHERE id = ?').get(device.otherUserId) as { full_name: string } | undefined)?.full_name ?? 'un collègue';
    const certain = device.verdict === 'OTHER';
    const n = { kind: 'DEVICE_USED_BY_OTHER' as const, title: `${user.fullName} a pointé ${certain ? 'depuis l’appareil' : 'depuis un appareil qui ressemble à celui'} de ${other}`, body: `${type === 'IN' ? 'Arrivée' : 'Départ'} à ${hhmm}`, link: '#arrivees' };
    notifyRoles(ctx, ['ADMIN', 'HR'], n, user.id);
    if (certain && device.otherUserId) notify(ctx, [device.otherUserId], { ...n, title: `Votre appareil « ${device.label} » a servi à ${user.fullName}`, link: null });
  }
  return punch;
}

/** Analyse seule, avant l'envoi : la personne voit si son visage est reconnu. Rien n'est enregistre. */
export async function faceCheckOnly(ctx: Ctx, userId: number, photo: string, frames: string[]): Promise<{ verdict: FaceVerdict; score: number | null }> {
  return faceCheck(ctx, userId, jpegBytes(photo), frames.map(jpegBytes));
}

/** Indices d'une arrivee pour la RH (lot 5). */
export function arrivalSignals(ctx: Ctx, punchId: number): ArrivalSignals | null {
  const p = ctx.db.prepare(`SELECT p.*, d.label AS device_label, o.full_name AS other_name FROM punches p
    LEFT JOIN web_devices d ON d.id = p.web_device_id LEFT JOIN users o ON o.id = p.device_other_user_id WHERE p.id = ?`).get(punchId) as Record<string, unknown> | undefined;
  if (!p) return null;
  const device = { verdict: (p.device_verdict as ArrivalSignals['device']['verdict']) ?? null, label: (p.device_label as string | null) ?? null, otherUserName: (p.other_name as string | null) ?? null };
  const face = { verdict: (p.face_verdict as ArrivalSignals['face']['verdict']) ?? null, score: (p.face_score as number | null) ?? null };
  const geo = { verdict: (p.geo_verdict as ArrivalSignals['geo']['verdict']) ?? null, distanceM: (p.geo_distance_m as number | null) ?? null, accuracyM: (p.geo_accuracy_m as number | null) ?? null };
  return { device, privateMode: p.private_mode === null || p.private_mode === undefined ? null : p.private_mode === 1, face, geo,
    highConfidence: device.verdict === 'OWN' && face.verdict === 'MATCH' && geo.verdict === 'INSIDE' && p.private_mode !== 1 };
}

/* ---------- PRES-007 : pointage fait hors ligne (app Android), reçu au retour de la connexion ---------- */
/** Au-delà, un pointage hors ligne est trop ancien pour être cru : les RH le corrigent à la main. */
export const OFFLINE_MAX_AGE_H = 72;
/** Écart toléré entre l'horloge du téléphone et l'heure GPS avant de le signaler aux RH. */
export const OFFLINE_CLOCK_SKEW_MIN = 10;

export async function offlinePunch(ctx: Ctx, user: User, input: OfflinePunchInput, ip: string | null): Promise<{ punch: Punch; duplicate: boolean }> {
  const now = ctx.now();
  // 0. Déjà reçu (l'app renvoie tant qu'elle n'a pas eu de réponse) : on renvoie le même pointage.
  const seen = ctx.db.prepare('SELECT * FROM punches WHERE offline_id = ?').get(input.offlineId) as Record<string, unknown> | undefined;
  if (seen) {
    if (seen.user_id !== user.id) throw conflict('OFFLINE_ID_TAKEN', 'Identifiant de pointage déjà utilisé.');
    return { punch: offlineRowToPunch(seen), duplicate: true };
  }
  // 1. Signature de l'appareil : sans défi du serveur, seul le PROPRE téléphone de la personne est accepté.
  const device = checkDevice(ctx, user.id, offlinePunchPayload(input), input.deviceKeyId, input.deviceSignature, null);
  if (device.verdict !== 'OWN') {
    audit(ctx, user.id, 'OFFLINE_PUNCH_REFUSED_DEVICE', 'punch', null, { type: input.type, device: device.verdict });
    throw new HttpError(403, 'DEVICE_REQUIRED', 'Un pointage hors ligne doit venir de votre propre téléphone, déjà utilisé pour pointer en ligne.');
  }
  // 2. Lieu : même règle qu'en ligne (au KiT Hub, position précise).
  const geo = checkGeo(ctx, input.geo, input.geoError);
  try { refuseOutsideSite(ctx, input.type, geo); }
  catch (e) { audit(ctx, user.id, 'WEB_PUNCH_REFUSED_SITE', 'punch', null, { type: input.type, offline: true, geo: geo.verdict, distanceM: geo.distanceM }); throw e; }
  // 3. Heure : l'heure GPS (satellites) quand elle existe, sinon l'horloge du téléphone. Jamais dans le futur, jamais trop vieille.
  const deviceAt = new Date(input.deviceAt), gpsAt = input.gpsAt ? new Date(input.gpsAt) : null;
  const at = gpsAt ?? deviceAt;
  if (at.getTime() > now.getTime() + 2 * 60_000) throw badRequest('OFFLINE_FUTURE', 'L’heure de ce pointage est dans le futur : vérifiez la date et l’heure du téléphone.');
  if (now.getTime() - at.getTime() > OFFLINE_MAX_AGE_H * 3_600_000) throw badRequest('OFFLINE_TOO_OLD', 'Ce pointage hors ligne a plus de 3 jours : demandez aux RH d’enregistrer votre heure.');
  const atIso = at.toISOString(), date = localParts(at, ctx.config.timezone).date;
  // 4. Photo à la première arrivée du jour, comme en ligne.
  const firstArrival = input.type === 'IN' && !ctx.db.prepare("SELECT 1 FROM punches WHERE user_id = ? AND work_date = ? AND type = 'IN' AND review_status != 'REJECTED' AND at < ?").get(user.id, date, atIso);
  const photo = firstArrival && input.photo ? jpegBytes(input.photo) : null;
  if (firstArrival && !photo) throw badRequest('PHOTO_REQUIRED', 'Une photo est demandée à l’arrivée.');
  const face = photo ? await faceCheck(ctx, user.id, photo, input.livenessFrames.map(jpegBytes)) : { verdict: null, score: null };
  // 5. Enregistrement, à valider par les RH (arrivée comme départ : l'heure vient du téléphone).
  const punch = transaction(ctx.db, () => {
    const before = ctx.db.prepare("SELECT type FROM punches WHERE user_id = ? AND work_date = ? AND review_status != 'REJECTED' AND at <= ? ORDER BY at DESC, id DESC LIMIT 1").get(user.id, date, atIso) as { type: PunchType } | undefined;
    const after = ctx.db.prepare("SELECT 1 FROM punches WHERE user_id = ? AND work_date = ? AND review_status != 'REJECTED' AND at > ?").get(user.id, date, atIso);
    if (after || (before?.type === 'IN' ? 'OUT' : 'IN') !== input.type) throw conflict('WRONG_ORDER', 'Ce pointage hors ligne ne suit pas vos pointages de la journée : demandez aux RH de le corriger.');
    const r = ctx.db.prepare(`INSERT INTO punches (user_id, type, at, work_date, ip, simulated, source, created_by, review_status,
        web_device_id, device_verdict, device_other_user_id, face_verdict, face_score, geo_verdict, geo_lat, geo_lng, geo_accuracy_m, geo_distance_m,
        offline, offline_id, device_at, gps_at, received_at)
      VALUES (?,?,?,?,?,0,'AGENT',?,'PENDING', ?,?,?, ?,?, ?,?,?,?,?, 1,?,?,?,?)`)
      .run(user.id, input.type, atIso, date, ip, user.id, device.deviceId, device.verdict, null, face.verdict, face.score,
        geo.verdict, geo.lat, geo.lng, geo.accuracyM, geo.distanceM, input.offlineId, deviceAt.toISOString(), gpsAt?.toISOString() ?? null, now.toISOString());
    const id = Number(r.lastInsertRowid);
    if (photo) {
      const dir = resolve(ROOT, ctx.config.photosDir);
      mkdirSync(dir, { recursive: true });
      writeFileSync(resolve(dir, `${id}.jpg`), photo);
      ctx.db.prepare('UPDATE punches SET photo_file = ? WHERE id = ?').run(`${id}.jpg`, id);
    }
    return offlineRowToPunch(ctx.db.prepare('SELECT * FROM punches WHERE id = ?').get(id) as Record<string, unknown>);
  });
  const skewMin = gpsAt ? Math.round(Math.abs(deviceAt.getTime() - gpsAt.getTime()) / 60_000) : null;
  audit(ctx, user.id, 'OFFLINE_PUNCH', 'punch', punch.id, { type: input.type, at: atIso, deviceAt: input.deviceAt, gpsAt: input.gpsAt, skewMin, geo: geo.verdict, face: face.verdict });
  const when = localParts(at, ctx.config.timezone).time, received = localParts(now, ctx.config.timezone).time;
  notifyRoles(ctx, ['ADMIN', 'HR'], { kind: 'ARRIVAL_TO_REVIEW', title: `${input.type === 'OUT' ? 'Départ' : 'Arrivée'} hors ligne de ${user.fullName} à ${when}`,
    body: `Reçu à ${received}${skewMin !== null && skewMin > OFFLINE_CLOCK_SKEW_MIN ? ` · l’heure du téléphone diffère de ${skewMin} min de l’heure GPS` : ''} · à valider`, link: '#arrivees' }, user.id);
  return { punch, duplicate: false };
}

function offlineRowToPunch(r: Record<string, unknown>): Punch {
  return { id: r.id as number, userId: r.user_id as number, type: r.type as PunchType, at: r.at as string, workDate: r.work_date as string, networkId: null,
    source: 'AGENT', simulated: false, reviewStatus: r.review_status as Punch['reviewStatus'], reviewNote: (r.review_note as string | null) ?? null };
}
