// Taches dans l'agenda et recapitulatif d'activite (semaine ou mois).
import { z } from 'zod';
import { EventKind, TaskPriority, TaskStatus } from './enums.ts';
import { Id, WorkDate } from './schemas.ts';

/** Une tache telle que l'agenda l'affiche : du jour de debut jusqu'a l'echeance (ou jusqu'a ce qu'elle soit terminee). */
export const AgendaTask = z.object({
  id: Id, assigneeId: Id, title: z.string(), status: TaskStatus, priority: TaskPriority, progress: z.number().int(),
  workDate: WorkDate, dueDate: WorkDate.nullable(), startTime: z.string().nullable(), endTime: z.string().nullable(),
  /** Dernier jour affiche : echeance, jour de fin si terminee, sinon (sans echeance) la fin de la periode demandee. */
  until: WorkDate, openEnded: z.boolean(), late: z.boolean(),
});
export type AgendaTask = z.infer<typeof AgendaTask>;

export const ActivityTask = z.object({
  id: Id, title: z.string(), description: z.string().nullable(), status: TaskStatus, priority: TaskPriority, progress: z.number().int(),
  workDate: WorkDate, dueDate: WorkDate.nullable(), completedOn: WorkDate.nullable(), late: z.boolean(),
});
export type ActivityTask = z.infer<typeof ActivityTask>;
export const ActivityNote = z.object({ taskId: Id, taskTitle: z.string(), at: z.string(), progress: z.number().int(), status: TaskStatus, note: z.string() });
export type ActivityNote = z.infer<typeof ActivityNote>;
export const ActivityEvent = z.object({ id: Id, title: z.string(), kind: EventKind, startsAt: z.string(), endsAt: z.string(), location: z.string().nullable() });
export type ActivityEvent = z.infer<typeof ActivityEvent>;

export const ActivityReport = z.object({
  person: z.object({ id: Id, fullName: z.string(), badgeId: z.string(), jobTitle: z.string().nullable() }),
  from: WorkDate, to: WorkDate,
  attendance: z.object({
    expectedDays: z.number().int(), presentDays: z.number().int(), lateDays: z.number().int(), absentDays: z.number().int(),
    leaveDays: z.number().int(), workedMinutes: z.number().int(), overtimeMinutes: z.number().int(),
  }),
  /** Terminees pendant la periode. */
  done: z.array(ActivityTask),
  /** Ouvertes a la fin de la periode (a faire, en cours, bloquees). */
  open: z.array(ActivityTask),
  notes: z.array(ActivityNote),
  events: z.array(ActivityEvent),
});
export type ActivityReport = z.infer<typeof ActivityReport>;
