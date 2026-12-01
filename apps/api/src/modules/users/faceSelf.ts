// Auto-enregistrement du visage, avec consentement et validation par les RH ou l'administration.
// La demande garde l'empreinte calculée et, le temps de la décision, les photos (dossier photos/face-requests).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FACE_CONSENT_VERSION, FaceDecisionInput, FaceSelfEnrollInput, Id, type FaceRequest, type MyFaceStatus } from '@kit-pulse/contracts';
import { ROOT, transaction } from '../../../../../db/lib.ts';
import { audit } from '../../core/audit.ts';
import type { Ctx } from '../../core/context.ts';
import { badRequest, conflict, notFound } from '../../core/errors.ts';
import { parse } from '../../core/module.ts';
import { notify, notifyRoles } from '../../core/notify.ts';
import { buildTemplate, MODEL } from '../../face/engine.ts';

type Route = (method: 'get' | 'post' | 'delete', path: string, handler: (a: { user: { id: number; fullName: string }; body: unknown; params: Record<string, string>; res: import('express').Response }) => unknown) => void;

export function faceSelfRoutes(ctx: Ctx, route: Route) {
  const dir = () => { const d = resolve(ROOT, ctx.config.photosDir, 'face-requests'); mkdirSync(d, { recursive: true }); return d; };
  const file = (rid: number, n: number) => resolve(dir(), `${rid}-${n}.jpg`);
  const dropPhotos = (rid: number, count: number) => { for (let n = 0; n < count; n++) rmSync(file(rid, n), { force: true }); };

  function myStatus(userId: number): MyFaceStatus {
    const t = ctx.db.prepare('SELECT created_at, consent_version FROM face_templates WHERE user_id = ?').get(userId) as { created_at: string; consent_version: string | null } | undefined;
    const r = ctx.db.prepare('SELECT id, status, created_at, review_note FROM face_requests WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(userId) as { id: number; status: 'PENDING' | 'APPROVED' | 'REJECTED'; created_at: string; review_note: string | null } | undefined;
    return { enrolled: !!t, enrolledAt: t?.created_at ?? null, consentVersion: t?.consent_version ?? null, request: r ? { id: r.id, status: r.status, createdAt: r.created_at, reviewNote: r.review_note } : null };
  }

  route('get', '/me/face', ({ user }) => myStatus(user.id));

  // La personne envoie ses photos après avoir accepté la lettre : la demande part en validation.
  route('post', '/me/face', async ({ user, body }) => {
    const input = parse(FaceSelfEnrollInput, body);
    if (ctx.db.prepare("SELECT 1 FROM face_requests WHERE user_id = ? AND status = 'PENDING'").get(user.id)) throw conflict('FACE_PENDING', 'Votre visage est déjà en attente de validation.');
    const buffers = input.photos.map((p) => Buffer.from(p.slice('data:image/jpeg;base64,'.length), 'base64'));
    const result = await buildTemplate(buffers);
    if ('error' in result) throw badRequest(result.error, result.error === 'NOT_ENOUGH_FACES' ? 'Visage non détecté sur assez de photos. Reprenez les photos dans un endroit bien éclairé.' : 'Les photos ne semblent pas montrer la même personne. Reprenez les photos.');
    const now = ctx.now().toISOString();
    const rid = Number(ctx.db.prepare('INSERT INTO face_requests (user_id, embedding, model, samples, consent_version, consent_at, photo_count, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(user.id, Buffer.from(new Float32Array(result.descriptor).buffer), MODEL, result.samples, input.consentVersion, now, buffers.length, now).lastInsertRowid);
    buffers.forEach((b, n) => writeFileSync(file(rid, n), b));
    audit(ctx, user.id, 'FACE_SELF_ENROLL', 'user', user.id, { request: rid, consentVersion: input.consentVersion });
    notifyRoles(ctx, ['ADMIN', 'HR'], { kind: 'FACE_TO_REVIEW', title: `${user.fullName} a enregistré son visage`, body: 'À valider avant qu’il serve au pointage', link: '#admin/faces' }, user.id);
    return myStatus(user.id);
  });

  // Retrait du consentement : empreinte et demandes supprimées immédiatement.
  route('delete', '/me/face', ({ user }) => {
    const reqs = ctx.db.prepare('SELECT id, photo_count FROM face_requests WHERE user_id = ?').all(user.id) as { id: number; photo_count: number }[];
    transaction(ctx.db, () => {
      ctx.db.prepare('DELETE FROM face_templates WHERE user_id = ?').run(user.id);
      ctx.db.prepare('DELETE FROM face_requests WHERE user_id = ?').run(user.id);
      audit(ctx, user.id, 'FACE_CONSENT_WITHDRAWN', 'user', user.id);
    });
    for (const r of reqs) dropPhotos(r.id, r.photo_count);
  });

  route('get', '/face/requests', () => (ctx.db.prepare(`SELECT r.id, r.user_id, u.full_name, u.badge_id, r.created_at, r.samples, r.photo_count, EXISTS(SELECT 1 FROM face_templates t WHERE t.user_id = r.user_id) AS enrolled
      FROM face_requests r JOIN users u ON u.id = r.user_id WHERE r.status = 'PENDING' AND u.is_active = 1 ORDER BY r.created_at`).all() as Record<string, unknown>[])
    .map((r): FaceRequest => ({ id: r.id as number, userId: r.user_id as number, fullName: r.full_name as string, badgeId: r.badge_id as string, createdAt: r.created_at as string, samples: r.samples as number, photos: r.photo_count as number, alreadyEnrolled: r.enrolled === 1 })));

  route('get', '/face/requests/:rid/photos/:n', ({ params, res }) => {
    const rid = parse(Id, params.rid), n = Number(params.n);
    const r = ctx.db.prepare("SELECT photo_count FROM face_requests WHERE id = ? AND status = 'PENDING'").get(rid) as { photo_count: number } | undefined;
    if (!r || !Number.isInteger(n) || n < 0 || n >= r.photo_count) throw notFound('Photo indisponible.');
    res.set('Cache-Control', 'private, no-store').type('image/jpeg').send(readFileSync(file(rid, n)));
  });

  // Décision : validée → devient l'empreinte de reconnaissance ; refusée → motif transmis. Les photos sont supprimées.
  route('post', '/face/requests/:rid', ({ params, body, user }) => {
    const rid = parse(Id, params.rid), input = parse(FaceDecisionInput, body);
    const r = ctx.db.prepare("SELECT * FROM face_requests WHERE id = ? AND status = 'PENDING'").get(rid) as Record<string, unknown> | undefined;
    if (!r) throw notFound('Demande introuvable ou déjà traitée.');
    if (r.user_id === user.id) throw badRequest('OWN_REQUEST', 'Une autre personne doit valider votre propre visage.');
    const now = ctx.now().toISOString();
    transaction(ctx.db, () => {
      ctx.db.prepare('UPDATE face_requests SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?').run(input.status, input.note, user.id, now, rid);
      if (input.status === 'APPROVED') ctx.db.prepare('INSERT OR REPLACE INTO face_templates (user_id, embedding, model, samples, consent_at, enrolled_by, created_at, consent_version) VALUES (?,?,?,?,?,?,?,?)')
        .run(r.user_id as number, r.embedding as Uint8Array, r.model as string, r.samples as number, r.consent_at as string, user.id, now, r.consent_version as string);
      audit(ctx, user.id, input.status === 'APPROVED' ? 'FACE_REQUEST_APPROVE' : 'FACE_REQUEST_REJECT', 'user', r.user_id as number, { request: rid });
    });
    dropPhotos(rid, r.photo_count as number);
    notify(ctx, [r.user_id as number], input.status === 'APPROVED'
      ? { kind: 'FACE_DECIDED', title: 'Votre visage est validé', body: 'Il sera reconnu à vos prochains pointages.', link: '#visage' }
      : { kind: 'FACE_DECIDED', title: 'Enregistrement du visage refusé', body: `${input.note ?? ''} · Vous pouvez le refaire.`, link: '#visage' });
  });

  // Invitation : chaque compte actif sans visage validé ni demande en attente reçoit une notification.
  route('post', '/face/invite', ({ user }) => {
    const ids = (ctx.db.prepare(`SELECT id FROM users u WHERE is_active = 1 AND role != 'ADMIN' AND id != ?
        AND NOT EXISTS (SELECT 1 FROM face_templates t WHERE t.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM face_requests r WHERE r.user_id = u.id AND r.status = 'PENDING')`).all(user.id) as { id: number }[]).map((r) => r.id);
    notify(ctx, ids, { kind: 'FACE_INVITE', title: 'Enregistrez votre visage', body: `${user.fullName} vous invite à enregistrer votre visage pour pointer.`, link: '#visage' });
    audit(ctx, user.id, 'FACE_INVITE', 'user', user.id, { invited: ids.length });
    return { invited: ids.length };
  });
  return { version: FACE_CONSENT_VERSION };
}
