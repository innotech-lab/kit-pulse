// Recapitulatif d'activite (REP-003) : ce qu'une personne a fait sur une semaine ou un mois.
// Taches terminees et en cours, notes de progression, agenda, et presence de la periode.
import type { ActivityReport, ActivityTask } from '@kit-pulse/contracts';
import type { Ctx } from '../../core/context.ts';
import { notFound } from '../../core/errors.ts';
import { localParts } from '../../core/time.ts';
import { computeDays } from '../attendance/public.ts';

const MAX_ITEMS = 300;

export function activityReport(ctx: Ctx, userId: number, from: string, to: string): ActivityReport {
  const tz = ctx.config.timezone, local = (iso: string) => localParts(new Date(iso), tz).date;
  const today = localParts(ctx.now(), tz).date;
  const person = ctx.db.prepare('SELECT id, full_name, badge_id, job_title FROM users WHERE id = ?').get(userId) as Record<string, unknown> | undefined;
  if (!person) throw notFound('Personne introuvable.');
  // Les bornes en UTC couvrent largement la periode locale ; le filtre exact se fait sur la date locale.
  const fromIso = `${from}T00:00:00.000Z`, toIso = new Date(Date.parse(`${to}T00:00:00.000Z`) + 2 * 86_400_000).toISOString();

  const toTask = (r: Record<string, unknown>): ActivityTask => {
    const completedOn = r.status === 'DONE' && r.completed_at ? local(r.completed_at as string) : null;
    const due = (r.due_date as string | null) ?? null;
    return {
      id: r.id as number, title: r.title as string, description: (r.description as string | null) ?? null, status: r.status as ActivityTask['status'],
      priority: r.priority as ActivityTask['priority'], progress: r.progress as number, workDate: r.work_date as string, dueDate: due, completedOn,
      late: completedOn ? !!due && completedOn > due : !!due && due < (to < today ? to : today),
    };
  };
  const done = (ctx.db.prepare("SELECT * FROM tasks WHERE assignee_id = ? AND status = 'DONE' AND completed_at >= ? AND completed_at < ? ORDER BY completed_at LIMIT ?")
    .all(userId, `${new Date(Date.parse(fromIso) - 86_400_000).toISOString()}`, toIso, MAX_ITEMS) as Record<string, unknown>[])
    .map(toTask).filter((t) => t.completedOn! >= from && t.completedOn! <= to);
  // Ouvertes a la fin de la periode : commencees avant la fin, pas terminees (ou terminees apres la periode).
  const open = (ctx.db.prepare(`SELECT * FROM tasks WHERE assignee_id = ? AND status != 'CANCELLED' AND work_date <= ?
      AND (status != 'DONE' OR completed_at >= ?) ORDER BY work_date, id LIMIT ?`).all(userId, to, fromIso, MAX_ITEMS) as Record<string, unknown>[])
    .filter((r) => r.status !== 'DONE' || !r.completed_at || local(r.completed_at as string) > to)
    .map((r) => ({ ...toTask(r), status: r.status === 'DONE' ? 'DOING' as const : r.status as ActivityTask['status'], completedOn: null }));
  const notes = (ctx.db.prepare(`SELECT u.task_id, t.title, u.at, u.progress, u.status, u.note FROM task_updates u JOIN tasks t ON t.id = u.task_id
      WHERE t.assignee_id = ? AND u.note IS NOT NULL AND trim(u.note) != '' AND u.at >= ? AND u.at < ? ORDER BY u.at LIMIT ?`)
    .all(userId, new Date(Date.parse(fromIso) - 86_400_000).toISOString(), toIso, MAX_ITEMS) as Record<string, unknown>[])
    .filter((n) => { const d = local(n.at as string); return d >= from && d <= to; })
    .map((n) => ({ taskId: n.task_id as number, taskTitle: n.title as string, at: n.at as string, progress: n.progress as number, status: n.status as ActivityTask['status'], note: n.note as string }));
  const events = (ctx.db.prepare('SELECT * FROM events WHERE user_id = ? AND starts_at < ? AND ends_at > ? ORDER BY starts_at LIMIT ?')
    .all(userId, toIso, new Date(Date.parse(fromIso) - 86_400_000).toISOString(), MAX_ITEMS) as Record<string, unknown>[])
    .filter((e) => { const d = local(e.starts_at as string); return d >= from && d <= to; })
    .map((e) => ({ id: e.id as number, title: e.title as string, kind: e.kind as ActivityReport['events'][number]['kind'], startsAt: e.starts_at as string, endsAt: e.ends_at as string, location: (e.location as string | null) ?? null }));

  const days = computeDays(ctx, userId, from, to);
  const count = (f: (d: (typeof days)[number]) => boolean) => days.filter(f).length;
  const worked = days.reduce((s, d) => s + (d.firstIn && d.lastOut ? Math.max(0, Math.round((Date.parse(d.lastOut) - Date.parse(d.firstIn)) / 60_000)) : 0), 0);
  return {
    person: { id: person.id as number, fullName: person.full_name as string, badgeId: person.badge_id as string, jobTitle: (person.job_title as string | null) ?? null },
    from, to,
    attendance: {
      expectedDays: count((d) => d.status === 'PRESENT' || d.status === 'LATE' || d.status === 'ABSENT'),
      presentDays: count((d) => d.status === 'PRESENT' || d.status === 'LATE'), lateDays: count((d) => d.status === 'LATE'),
      absentDays: count((d) => d.status === 'ABSENT'), leaveDays: count((d) => d.status === 'LEAVE'),
      workedMinutes: worked, overtimeMinutes: days.reduce((s, d) => s + d.minutesEarly + d.minutesAfter, 0),
    },
    done, open, notes, events,
  };
}
