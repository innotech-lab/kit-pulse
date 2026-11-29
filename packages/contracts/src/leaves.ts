// Conges : demande par lettre, decision RH/administration, jours de conge comptes dans les presences.
import { z } from 'zod';
import { Id, WorkDate } from './schemas.ts';

export const LeaveKind = z.enum(['ANNUAL', 'SICK', 'MATERNITY', 'PATERNITY', 'FAMILY', 'UNPAID', 'OTHER']);
export type LeaveKind = z.infer<typeof LeaveKind>;
export const LeaveStatus = z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']);
export type LeaveStatus = z.infer<typeof LeaveStatus>;

/** La lettre de demande, ecrite dans la plateforme. */
export const LeaveRequestInput = z.object({
  kind: LeaveKind, startDate: WorkDate, endDate: WorkDate,
  subject: z.string().trim().min(3).max(150),
  letter: z.string().trim().min(30, 'La lettre doit faire au moins 30 caractères.').max(5000),
}).refine((v) => v.startDate <= v.endDate, { message: 'La date de fin doit suivre la date de début.', path: ['endDate'] });
export type LeaveRequestInput = z.infer<typeof LeaveRequestInput>;

/** Decision : accorde (dates accordees, eventuellement differentes) ou refuse (motif obligatoire). */
export const LeaveDecisionInput = z.discriminatedUnion('status', [
  z.object({ status: z.literal('APPROVED'), grantedStart: WorkDate, grantedEnd: WorkDate, note: z.string().trim().max(1000).nullable().default(null) })
    .refine((v) => v.grantedStart <= v.grantedEnd, { message: 'La date de fin doit suivre la date de début.', path: ['grantedEnd'] }),
  z.object({ status: z.literal('REJECTED'), note: z.string().trim().min(3, 'Indiquez le motif du refus.').max(1000) }),
]);
export type LeaveDecisionInput = z.infer<typeof LeaveDecisionInput>;
export const LeaveCancelInput = z.object({ note: z.string().trim().max(1000).nullable().default(null) });

export const Leave = z.object({
  id: Id, userId: Id, fullName: z.string(), badgeId: z.string(), kind: LeaveKind,
  startDate: WorkDate, endDate: WorkDate, subject: z.string(), letter: z.string(), status: LeaveStatus,
  grantedStart: WorkDate.nullable(), grantedEnd: WorkDate.nullable(),
  /** Jours de travail couverts (horaires, hors jours feries) : dates accordees si accorde, sinon demandees. */
  workDays: z.number().int(),
  reviewedBy: z.string().nullable(), reviewedAt: z.string().nullable(), reviewNote: z.string().nullable(), createdAt: z.string(),
});
export type Leave = z.infer<typeof Leave>;
