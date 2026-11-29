// Conges (LEAVE-001, LEAVE-002). Chacun demande par une lettre ; les RH ou l'administration decident.
// Un conge accorde est connu du systeme : ses jours de travail sont « En conge », ni absence ni retard.
import { Id, LeaveCancelInput, LeaveDecisionInput, LeaveRequestInput, type Leave } from '@kit-pulse/contracts';
import { audit } from '../../core/audit.ts';
import type { Ctx } from '../../core/context.ts';
import { badRequest, conflict, forbidden, notFound } from '../../core/errors.ts';
import { createModule, parse } from '../../core/module.ts';
import { notify, notifyRoles } from '../../core/notify.ts';
import { localParts } from '../../core/time.ts';

export const LEAVE_KIND_LABEL: Record<Leave['kind'], string> = {
  ANNUAL: 'Congé annuel', SICK: 'Congé maladie', MATERNITY: 'Congé de maternité', PATERNITY: 'Congé de paternité',
  FAMILY: 'Congé de circonstance', UNPAID: 'Congé sans solde', OTHER: 'Autre congé',
};
/** Une demande ne remonte pas a plus de 30 jours (ex. maladie declaree au retour) et ne depasse pas un an. */
const MAX_PAST_DAYS = 30, MAX_SPAN_DAYS = 366;

const addDays = (date: string, n: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const spanDays = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;
const frDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const periodText = (a: string, b: string) => (a === b ? `le ${frDate(a)}` : `du ${frDate(a)} au ${frDate(b)}`);

/** Jours de travail entre deux dates (selon les horaires, hors jours feries). */
export function workDaysBetween(ctx: Ctx, from: string, to: string): number {
  const worked = new Set((ctx.db.prepare('SELECT weekday FROM work_schedule').all() as { weekday: number }[]).map((r) => r.weekday));
  const holidays = new Set((ctx.db.prepare('SELECT date FROM holidays WHERE date BETWEEN ? AND ?').all(from, to) as { date: string }[]).map((h) => h.date));
  let n = 0;
  for (let d = from, i = 0; d <= to && i < MAX_SPAN_DAYS + 1; d = addDays(d, 1), i++) {
    if (worked.has(new Date(`${d}T00:00:00Z`).getUTCDay() || 7) && !holidays.has(d)) n++;
  }
  return n;
}

const SELECT = `SELECT l.*, u.full_name, u.badge_id, rv.full_name AS reviewer FROM leaves l
  JOIN users u ON u.id = l.user_id LEFT JOIN users rv ON rv.id = l.reviewed_by`;

export default function leavesModule(ctx: Ctx) {
  const { router, route } = createModule(ctx, 'leaves');
  const toLeave = (r: Record<string, unknown>): Leave => {
    const s = (r.granted_start as string | null) ?? (r.start_date as string), e = (r.granted_end as string | null) ?? (r.end_date as string);
    return {
      id: r.id as number, userId: r.user_id as number, fullName: r.full_name as string, badgeId: r.badge_id as string, kind: r.kind as Leave['kind'],
      startDate: r.start_date as string, endDate: r.end_date as string, subject: r.subject as string, letter: r.letter as string, status: r.status as Leave['status'],
      grantedStart: (r.granted_start as string | null) ?? null, grantedEnd: (r.granted_end as string | null) ?? null,
      workDays: workDaysBetween(ctx, s, e),
      reviewedBy: (r.reviewer as string | null) ?? null, reviewedAt: (r.reviewed_at as string | null) ?? null, reviewNote: (r.review_note as string | null) ?? null,
      createdAt: r.created_at as string,
    };
  };
  const byId = (id: number) => ctx.db.prepare(`${SELECT} WHERE l.id = ?`).get(id) as Record<string, unknown> | undefined;
  const today = () => localParts(ctx.now(), ctx.config.timezone).date;
  /** Refuse un chevauchement avec un autre conge en attente ou accorde de la meme personne. */
  const assertNoOverlap = (userId: number, from: string, to: string, exceptId = 0) => {
    const clash = ctx.db.prepare(`SELECT id FROM leaves WHERE user_id = ? AND id != ? AND (
        (status = 'PENDING' AND start_date <= ? AND end_date >= ?) OR (status = 'APPROVED' AND granted_start <= ? AND granted_end >= ?)) LIMIT 1`)
      .get(userId, exceptId, to, from, to, from);
    if (clash) throw conflict('LEAVE_OVERLAP', 'Ces dates chevauchent un autre congé déjà demandé ou accordé.');
  };
  const assertRange = (from: string, to: string) => {
    if (from < addDays(today(), -MAX_PAST_DAYS)) throw badRequest('LEAVE_TOO_OLD', `Un congé ne peut pas commencer plus de ${MAX_PAST_DAYS} jours dans le passé.`);
    if (spanDays(from, to) > MAX_SPAN_DAYS) throw badRequest('LEAVE_TOO_LONG', 'Un congé ne peut pas dépasser un an.');
    if (workDaysBetween(ctx, from, to) === 0) throw badRequest('LEAVE_NO_WORKDAY', 'Ces dates ne contiennent aucun jour de travail.');
  };

  route('post', '/', ({ user, body, res }) => {
    const input = parse(LeaveRequestInput, body);
    assertRange(input.startDate, input.endDate);
    assertNoOverlap(user.id, input.startDate, input.endDate);
    const r = ctx.db.prepare('INSERT INTO leaves (user_id, kind, start_date, end_date, subject, letter, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(user.id, input.kind, input.startDate, input.endDate, input.subject, input.letter, ctx.now().toISOString());
    const id = Number(r.lastInsertRowid);
    audit(ctx, user.id, 'LEAVE_REQUEST', 'leave', id, { kind: input.kind, from: input.startDate, to: input.endDate });
    notifyRoles(ctx, ['ADMIN', 'HR'], { kind: 'LEAVE_REQUESTED', title: `Demande de congé de ${user.fullName}`,
      body: `${LEAVE_KIND_LABEL[input.kind]} ${periodText(input.startDate, input.endDate)} · « ${input.subject} »`, link: '#conges' }, user.id);
    res.status(201);
    return toLeave(byId(id)!);
  });
  route('get', '/me', ({ user }) => (ctx.db.prepare(`${SELECT} WHERE l.user_id = ? ORDER BY l.start_date DESC, l.id DESC`).all(user.id) as Record<string, unknown>[]).map(toLeave));
  route('post', '/:id/withdraw', ({ user, params }) => {
    const id = parse(Id, params.id), row = byId(id);
    if (!row || row.user_id !== user.id) throw notFound('Demande introuvable.');
    if (row.status !== 'PENDING') throw conflict('ALREADY_REVIEWED', 'Cette demande a déjà été traitée : contactez les RH.');
    ctx.db.prepare("UPDATE leaves SET status = 'CANCELLED', reviewed_at = ?, review_note = ? WHERE id = ?").run(ctx.now().toISOString(), 'Retirée par la personne', id);
    audit(ctx, user.id, 'LEAVE_WITHDRAW', 'leave', id);
    return toLeave(byId(id)!);
  });

  route('get', '/', () => (ctx.db.prepare(`${SELECT} ORDER BY CASE l.status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END,
      CASE l.status WHEN 'PENDING' THEN l.created_at END ASC, COALESCE(l.granted_start, l.start_date) DESC LIMIT 500`).all() as Record<string, unknown>[]).map(toLeave));
  route('post', '/:id/decision', ({ user, params, body }) => {
    const id = parse(Id, params.id), input = parse(LeaveDecisionInput, body), row = byId(id);
    if (!row) throw notFound('Demande introuvable.');
    if (row.user_id === user.id) throw forbidden('On ne décide jamais de son propre congé.');
    if (row.status !== 'PENDING') throw conflict('ALREADY_REVIEWED', 'Cette demande a déjà été traitée.');
    const at = ctx.now().toISOString(), kind = LEAVE_KIND_LABEL[row.kind as Leave['kind']];
    if (input.status === 'APPROVED') {
      assertRange(input.grantedStart, input.grantedEnd);
      assertNoOverlap(row.user_id as number, input.grantedStart, input.grantedEnd, id);
      ctx.db.prepare("UPDATE leaves SET status = 'APPROVED', granted_start = ?, granted_end = ?, reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?")
        .run(input.grantedStart, input.grantedEnd, user.id, at, input.note, id);
      const changed = input.grantedStart !== row.start_date || input.grantedEnd !== row.end_date;
      notify(ctx, [row.user_id as number], { kind: 'LEAVE_DECIDED', title: 'Congé accordé',
        body: `${kind} accordé ${periodText(input.grantedStart, input.grantedEnd)}${changed ? ' (dates modifiées par les RH)' : ''}${input.note ? ` · ${input.note}` : ''}`, link: '#conges' });
    } else {
      ctx.db.prepare("UPDATE leaves SET status = 'REJECTED', reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?").run(user.id, at, input.note, id);
      notify(ctx, [row.user_id as number], { kind: 'LEAVE_DECIDED', title: 'Congé refusé', body: `${kind} ${periodText(row.start_date as string, row.end_date as string)} · ${input.note}`, link: '#conges' });
    }
    audit(ctx, user.id, `LEAVE_${input.status}`, 'leave', id, input);
    return toLeave(byId(id)!);
  });
  // Retour anticipe ou erreur : le conge accorde est annule a partir d'aujourd'hui (les jours deja passes restent en conge).
  route('post', '/:id/cancel', ({ user, params, body }) => {
    const id = parse(Id, params.id), input = parse(LeaveCancelInput, body), row = byId(id);
    if (!row) throw notFound('Congé introuvable.');
    if (row.user_id === user.id) throw forbidden('On ne modifie jamais son propre congé.');
    if (row.status !== 'APPROVED') throw conflict('NOT_APPROVED', 'Seul un congé accordé peut être annulé.');
    const t = today(), at = ctx.now().toISOString();
    if ((row.granted_end as string) < t) throw conflict('LEAVE_OVER', 'Ce congé est déjà terminé.');
    if ((row.granted_start as string) < t) {
      // Deja commence : on l'arrete hier, il reste accorde pour les jours passes.
      ctx.db.prepare('UPDATE leaves SET granted_end = ?, review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?').run(addDays(t, -1), input.note ?? 'Retour anticipé', user.id, at, id);
    } else {
      ctx.db.prepare("UPDATE leaves SET status = 'CANCELLED', review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?").run(input.note ?? 'Annulé par les RH', user.id, at, id);
    }
    audit(ctx, user.id, 'LEAVE_CANCEL', 'leave', id, { note: input.note });
    notify(ctx, [row.user_id as number], { kind: 'LEAVE_CANCELLED', title: 'Congé modifié par les RH',
      body: `${(row.granted_start as string) < t ? `Votre congé se termine le ${frDate(addDays(t, -1))}` : 'Votre congé est annulé'}${input.note ? ` · ${input.note}` : ''}`, link: '#conges' });
    return toLeave(byId(id)!);
  });
  return router;
}
