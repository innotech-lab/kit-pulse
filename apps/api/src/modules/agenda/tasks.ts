// Les taches dans l'agenda, sans double saisie : on les lit dans la table des taches.
import type { AgendaTask } from '@kit-pulse/contracts';
import type { Ctx } from '../../core/context.ts';
import { localParts } from '../../core/time.ts';

/** Jour local (Bujumbura) d'un instant ISO. */
export const localDate = (ctx: Ctx, iso: string) => localParts(new Date(iso), ctx.config.timezone).date;

/**
 * Taches d'une personne visibles entre from et to : du jour de debut jusqu'a l'echeance.
 * Sans echeance (delai indetermine), la tache reste affichee chaque jour jusqu'a ce qu'elle soit terminee.
 * Les taches annulees n'apparaissent pas.
 */
export function tasksForAgenda(ctx: Ctx, userId: number, from: string, to: string): AgendaTask[] {
  const today = localParts(ctx.now(), ctx.config.timezone).date;
  const rows = ctx.db.prepare(`SELECT * FROM tasks WHERE assignee_id = ? AND status != 'CANCELLED' AND work_date <= ?
      AND (status != 'DONE' OR completed_at IS NULL OR completed_at >= ?) ORDER BY start_time IS NULL, start_time, work_date, id`)
    .all(userId, to, `${from}T00:00:00.000Z`) as Record<string, unknown>[];
  const out: AgendaTask[] = [];
  for (const r of rows) {
    const done = r.status === 'DONE';
    const completedOn = done && r.completed_at ? localDate(ctx, r.completed_at as string) : null;
    const due = (r.due_date as string | null) ?? null;
    // Terminee : jusqu'au jour ou elle a ete terminee (au plus tard l'echeance prevue si elle est passee avant).
    const until = completedOn ? (due && due < completedOn ? completedOn : (due ?? completedOn)) : (due ?? (to > today ? to : today));
    const shownUntil = completedOn && completedOn < until ? completedOn : until;
    if (shownUntil < from) continue;
    out.push({
      id: r.id as number, assigneeId: r.assignee_id as number, title: r.title as string, status: r.status as AgendaTask['status'],
      priority: r.priority as AgendaTask['priority'], progress: r.progress as number, workDate: r.work_date as string, dueDate: due,
      startTime: (r.start_time as string | null) ?? null, endTime: (r.end_time as string | null) ?? null,
      until: shownUntil < (r.work_date as string) ? (r.work_date as string) : shownUntil, openEnded: !due && !done,
      late: !done && !!due && due < today,
    });
  }
  return out;
}
