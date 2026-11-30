// Daniel. Bilans (REP-001, REP-002), calcules via attendance/public.ts.
import { Id, Range, RangeForUser, type PersonReport } from '@kit-pulse/contracts';
import { activityReport } from './activity.ts';
import type { Ctx } from '../../core/context.ts';
import { badRequest, forbidden, notFound } from '../../core/errors.ts';
import { createModule, parse } from '../../core/module.ts';
import { computeDays } from '../attendance/public.ts';

export function personReport(ctx: Ctx, userId: number, fullName: string, from: string, to: string): PersonReport {
  const days = computeDays(ctx, userId, from, to);
  const count = (f: (d: (typeof days)[number]) => boolean) => days.filter(f).length;
  const tasks = ctx.db.prepare("SELECT status, progress FROM tasks WHERE assignee_id = ? AND work_date BETWEEN ? AND ? AND status != 'CANCELLED'").all(userId, from, to) as { status: string; progress: number }[];
  return {
    userId, fullName,
    expectedDays: count((d) => d.status === 'PRESENT' || d.status === 'LATE' || d.status === 'ABSENT'),
    presentDays: count((d) => d.status === 'PRESENT' || d.status === 'LATE'),
    lateJustified: count((d) => d.status === 'LATE' && d.justified),
    lateUnjustified: count((d) => d.status === 'LATE' && !d.justified),
    absentJustified: count((d) => d.status === 'ABSENT' && d.justified),
    absentUnjustified: count((d) => d.status === 'ABSENT' && !d.justified),
    tasksPlanned: tasks.length,
    tasksDone: tasks.filter((t) => t.status === 'DONE').length,
    averageProgress: tasks.length ? Math.round(tasks.reduce((s, t) => s + t.progress, 0) / tasks.length) : 0,
    overtimeMinutes: days.reduce((s, d) => s + d.minutesEarly + d.minutesAfter, 0),
    overtimeDays: count((d) => d.minutesEarly + d.minutesAfter > 0),
    leaveDays: count((d) => d.status === 'LEAVE'),
  };
}

export default function reportsModule(ctx: Ctx) {
  const { router, route } = createModule(ctx, 'reports');
  route('get', '/me', ({ user, query }) => {
    const r = parse(Range, query);
    return personReport(ctx, user.id, user.fullName, r.from, r.to);
  });
  // Recap d'activite : le sien ; celui d'une autre personne pour les RH et l'administration. Au plus 3 mois.
  route('get', '/activity', ({ user, query }) => {
    const r = parse(RangeForUser, query), who = r.userId ?? user.id;
    if (who !== user.id && user.role !== 'ADMIN' && user.role !== 'HR') throw forbidden('Seuls les RH et l’administration consultent le récap d’une autre personne.');
    if (r.from > r.to || Date.parse(r.to) - Date.parse(r.from) > 93 * 86_400_000) throw badRequest('INVALID_RANGE', 'Période invalide (3 mois au plus).');
    return activityReport(ctx, who, r.from, r.to);
  });
  route('get', '/team', ({ query }) => {
    const r = parse(Range, query);
    const users = ctx.db.prepare("SELECT id, full_name FROM users WHERE is_active = 1 AND role != 'ADMIN' ORDER BY full_name").all() as { id: number; full_name: string }[];
    return users.map((u) => personReport(ctx, u.id, u.full_name, r.from, r.to));
  });
  route('get', '/users/:id', ({ params, query }) => {
    const id = parse(Id, params.id);
    const r = parse(Range, query);
    const u = ctx.db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(id) as { id: number; full_name: string } | undefined;
    if (!u) throw notFound('Personne introuvable.');
    return personReport(ctx, u.id, u.full_name, r.from, r.to);
  });
  return router;
}
