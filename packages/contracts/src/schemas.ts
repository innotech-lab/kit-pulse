// CONTRAT D'API GELE. Toute evolution passe par Alain (voir docs/ANTI-CONFLITS.md).
import { z } from 'zod';
import { AvailabilityStatus, DayStatus, EventKind, JustificationKind, JustificationStatus, PunchType, Role, TaskPriority, TaskStatus } from './enums.ts';

export const Id = z.coerce.number().int().positive();
export const WorkDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue : AAAA-MM-JJ');
export const IsoDate = z.iso.datetime();
export const Range = z.object({ from: WorkDate, to: WorkDate }).refine((r) => r.from <= r.to, 'from doit preceder to');
export const RangeForUser = z.object({ from: WorkDate, to: WorkDate, userId: Id.optional() });
const text = (max: number) => z.string().trim().min(1).max(max);
export const Password = z.string().min(10).max(128);

// --- Comptes (Daniel)
export const LoginInput = z.object({ email: z.email().max(160), password: z.string().min(1).max(128) });
export const EmailDomainInput = z.object({ domain: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Ex. kit-hub.com') });
export const ChangePasswordInput = z.object({ current: z.string().min(1).max(128), next: Password });
export const User = z.object({
  id: Id, badgeId: z.string(), email: z.string(), fullName: z.string(), role: Role,
  jobTitle: z.string().nullable(), isActive: z.boolean(), mustChangePassword: z.boolean(),
});
export type User = z.infer<typeof User>;
export const BadgeId = z.string().trim().regex(/^[A-Z0-9-]{3,20}$/, 'Ex. KH-001');
export const CreateUserInput = z.object({ badgeId: BadgeId.optional(), email: z.email().max(160), fullName: text(120), role: Role, jobTitle: text(120).nullable().default(null), password: Password });
export const UpdateUserInput = z.object({ badgeId: BadgeId, email: z.email().max(160), fullName: text(120), role: Role, jobTitle: text(120).nullable() }).partial();
export const ResetPasswordInput = z.object({ password: Password });
export const DirectoryEntry = z.object({ id: Id, badgeId: z.string(), fullName: z.string(), jobTitle: z.string().nullable() });
export type DirectoryEntry = z.infer<typeof DirectoryEntry>;

// --- Pointage
export const ChallengeInput = z.object({ type: PunchType });
export const PunchReviewStatus = z.enum(['PENDING', 'APPROVED', 'REJECTED']);
export type PunchReviewStatus = z.infer<typeof PunchReviewStatus>;
export const Punch = z.object({ id: Id, userId: Id, type: PunchType, at: IsoDate, workDate: WorkDate, networkId: Id.nullable(), source: z.enum(['AGENT', 'MANUAL']), simulated: z.boolean(),
  reviewStatus: PunchReviewStatus.default('APPROVED'), reviewNote: z.string().nullable().default(null) });
/** Arrivee a valider par les RH (photo prise au pointage, gardee 7 jours). */
export const ArrivalReview = z.object({ punchId: Id, userId: Id, fullName: z.string(), badgeId: z.string(), at: IsoDate, workDate: WorkDate, deviceLabel: z.string().nullable(),
  hasPhoto: z.boolean(), reviewStatus: PunchReviewStatus, reviewNote: z.string().nullable(), reviewedAt: IsoDate.nullable(), reviewedBy: z.string().nullable(),
  /** Pointage hors ligne (arrivée ou départ) : heures du téléphone, du GPS et de réception, pour les RH. */
  type: PunchType.default('IN'), offline: z.boolean().default(false), deviceAt: IsoDate.nullable().default(null), gpsAt: IsoDate.nullable().default(null), receivedAt: IsoDate.nullable().default(null) });
export type ArrivalReview = z.infer<typeof ArrivalReview>;
export const ArrivalDecisionInput = z.object({ status: z.enum(['APPROVED', 'REJECTED']), note: z.string().trim().max(300).nullable().default(null) })
  .refine((d) => d.status === 'APPROVED' || !!d.note, { message: 'Un motif est obligatoire pour refuser.', path: ['note'] });
export type ArrivalDecisionInput = z.infer<typeof ArrivalDecisionInput>;
export type Punch = z.infer<typeof Punch>;
export const ManualPunchInput = z.object({ userId: Id, type: PunchType, at: IsoDate, reason: text(300) });

// --- Assiduite (Dancile)
export const AttendanceDay = z.object({
  userId: Id, workDate: WorkDate, status: DayStatus, minutesLate: z.number().int().min(0),
  firstIn: IsoDate.nullable(), lastOut: IsoDate.nullable(), missingOut: z.boolean(),
  justificationStatus: JustificationStatus.nullable(), justified: z.boolean(),
  /** Heures sup mesurees (non validees) : minutes avant le debut et apres la fin de l'horaire, seuil de 15 min. */
  minutesEarly: z.number().int().min(0).default(0), minutesAfter: z.number().int().min(0).default(0),
  /** Arrivee du jour encore a valider par les RH : la journee compte deja, avec l'etiquette « a valider ». */
  arrivalPending: z.boolean().default(false),
});
export type AttendanceDay = z.infer<typeof AttendanceDay>;
export const ScheduleDay = z.object({ weekday: z.number().int().min(1).max(7), startTime: z.string().regex(/^\d{2}:\d{2}$/), endTime: z.string().regex(/^\d{2}:\d{2}$/), graceMinutes: z.number().int().min(0).max(120) });
export const UpdateScheduleInput = z.object({ days: z.array(ScheduleDay).max(7) });
export const HolidayInput = z.object({ date: WorkDate, label: text(120) });
export const JustificationInput = z.object({ workDate: WorkDate, kind: JustificationKind, reason: text(1000) });
export const ReviewInput = z.object({ status: z.enum(['ACCEPTED', 'REJECTED']), note: z.string().max(500).nullable().default(null) });
export const Justification = z.object({ id: Id, userId: Id, workDate: WorkDate, kind: JustificationKind, reason: z.string(), status: JustificationStatus, reviewNote: z.string().nullable() });

// --- Taches et disponibilite (Beoline)
export const Task = z.object({
  id: Id, title: z.string(), description: z.string().nullable(), assigneeId: Id, createdBy: Id,
  priority: TaskPriority, status: TaskStatus, progress: z.number().int().min(0).max(100), workDate: WorkDate, dueDate: WorkDate.nullable(),
  /** Creneau dans l'agenda (heure locale), facultatif. */
  startTime: z.string().nullable().default(null), endTime: z.string().nullable().default(null),
});
export type Task = z.infer<typeof Task>;
const Hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure attendue : HH:MM');
const slotOk = (v: { startTime?: string | null; endTime?: string | null }) => (v.startTime == null) === (v.endTime == null) && (v.startTime == null || v.startTime < v.endTime!);
const dueOk = (v: { workDate?: string; dueDate?: string | null }) => !v.workDate || !v.dueDate || v.dueDate >= v.workDate;
export const CreateTaskInput = z.object({ title: text(160), description: z.string().max(2000).nullable().default(null), assigneeId: Id, priority: TaskPriority.default('NORMAL'), workDate: WorkDate, dueDate: WorkDate.nullable().default(null), startTime: Hhmm.nullable().default(null), endTime: Hhmm.nullable().default(null) })
  .refine(slotOk, { message: 'Indiquez l’heure de début et de fin (la fin apres le debut), ou aucune.', path: ['endTime'] }).refine(dueOk, { message: 'L’échéance doit suivre la date de début.', path: ['dueDate'] });
export const UpdateTaskInput = z.object({ title: text(160), description: z.string().max(2000).nullable(), assigneeId: Id, priority: TaskPriority, workDate: WorkDate, dueDate: WorkDate.nullable(), startTime: Hhmm.nullable(), endTime: Hhmm.nullable() }).partial();
export const ProgressInput = z.object({ progress: z.number().int().min(0).max(100), status: TaskStatus, note: z.string().max(500).nullable().default(null) });
export const Availability = z.object({ userId: Id, fullName: z.string(), status: AvailabilityStatus, note: z.string().nullable(), until: IsoDate.nullable() });
export type Availability = z.infer<typeof Availability>;
export const AvailabilityInput = z.object({ status: AvailabilityStatus, note: z.string().max(140).nullable().default(null), until: IsoDate.nullable().default(null) });

// --- Agenda (Alain)
export const AgendaEvent = z.object({ id: Id, userId: Id, title: z.string(), kind: EventKind, startsAt: IsoDate, endsAt: IsoDate, location: z.string().nullable(), taskId: Id.nullable() });
export type AgendaEvent = z.infer<typeof AgendaEvent>;
export const AgendaInput = z.object({ title: text(160), kind: EventKind, startsAt: IsoDate, endsAt: IsoDate, location: z.string().max(160).nullable().default(null), taskId: Id.nullable().default(null), userId: Id.optional() });
export const AgendaUpdateInput = z.object({ title: text(160), kind: EventKind, startsAt: IsoDate, endsAt: IsoDate, location: z.string().max(160).nullable(), taskId: Id.nullable() }).partial();

// --- Bilans (Daniel)
export const PersonReport = z.object({
  userId: Id, fullName: z.string(), expectedDays: z.number().int(), presentDays: z.number().int(),
  lateJustified: z.number().int(), lateUnjustified: z.number().int(), absentJustified: z.number().int(), absentUnjustified: z.number().int(),
  tasksPlanned: z.number().int(), tasksDone: z.number().int(), averageProgress: z.number(),
  overtimeMinutes: z.number().int().default(0), overtimeDays: z.number().int().default(0),
  /** Jours de conge accorde (ni absence ni retard). */
  leaveDays: z.number().int().default(0),
});
export type PersonReport = z.infer<typeof PersonReport>;

// Types inferes (manquaient : debloque le typecheck du web).
export type Id = z.infer<typeof Id>;
export type WorkDate = z.infer<typeof WorkDate>;
export type IsoDate = z.infer<typeof IsoDate>;
export type Range = z.infer<typeof Range>;
export type RangeForUser = z.infer<typeof RangeForUser>;
export type Password = z.infer<typeof Password>;
export type LoginInput = z.infer<typeof LoginInput>;
export type EmailDomainInput = z.infer<typeof EmailDomainInput>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordInput>;
export type BadgeId = z.infer<typeof BadgeId>;
export type CreateUserInput = z.infer<typeof CreateUserInput>;
export type UpdateUserInput = z.infer<typeof UpdateUserInput>;
export type ResetPasswordInput = z.infer<typeof ResetPasswordInput>;
export type ChallengeInput = z.infer<typeof ChallengeInput>;
export type ManualPunchInput = z.infer<typeof ManualPunchInput>;
export type ScheduleDay = z.infer<typeof ScheduleDay>;
export type UpdateScheduleInput = z.infer<typeof UpdateScheduleInput>;
export type HolidayInput = z.infer<typeof HolidayInput>;
export type JustificationInput = z.infer<typeof JustificationInput>;
export type ReviewInput = z.infer<typeof ReviewInput>;
export type Justification = z.infer<typeof Justification>;
export type CreateTaskInput = z.infer<typeof CreateTaskInput>;
export type UpdateTaskInput = z.infer<typeof UpdateTaskInput>;
export type ProgressInput = z.infer<typeof ProgressInput>;
export type AvailabilityInput = z.infer<typeof AvailabilityInput>;
export type AgendaInput = z.infer<typeof AgendaInput>;
export type AgendaUpdateInput = z.infer<typeof AgendaUpdateInput>;
