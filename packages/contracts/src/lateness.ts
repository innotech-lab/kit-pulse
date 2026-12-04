// Retard du jour, affiché sur la page Pointage (web et mobile) : même calcul des deux côtés,
// à l'heure de Bujumbura (clock.ts), quel que soit le fuseau ou l'horloge de l'appareil.
import { siteDay, siteInstant, siteParts } from './clock.ts';
// - pas encore arrivé et l'heure de début + tolérance est passée → retard « en cours » qui grandit ;
// - arrivé en retard → retard constaté (celui calculé par le serveur s'il est connu).

export interface LatenessSchedule { weekday: number; startTime: string; graceMinutes?: number }
export interface LatenessDay { status: string; minutesLate: number; justified?: boolean; justificationStatus?: string | null }
export type Lateness =
  | { kind: 'running'; minutes: number; start: string }
  | { kind: 'arrived'; minutes: number; start: string; justified: boolean; justificationPending: boolean };

/** « 30 min », « 1 h 05 » */
export const lateLabel = (minutes: number) => { const m = Math.max(0, Math.round(minutes)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

export function lateness({ now, schedule, day, firstIn }: { now: Date; schedule: LatenessSchedule[]; day?: LatenessDay | null; firstIn?: string | null }): Lateness | null {
  const parts = siteParts(now);
  const slot = schedule.find((s) => s.weekday === parts.weekday);
  if (!slot) return null; // jour non travaillé
  if (day && ['HOLIDAY', 'OFF', 'LEAVE'].includes(day.status)) return null;
  const start = siteInstant(siteDay(now), slot.startTime);
  const grace = slot.graceMinutes ?? 0;
  if (firstIn) {
    const measured = Math.round((new Date(firstIn).getTime() - start.getTime()) / 60000);
    const minutes = day && day.minutesLate > 0 ? day.minutesLate : measured > grace ? measured : 0;
    if (minutes <= 0) return null;
    return { kind: 'arrived', minutes, start: slot.startTime, justified: !!day?.justified, justificationPending: day?.justificationStatus === 'PENDING' };
  }
  const minutes = Math.floor((now.getTime() - start.getTime()) / 60000);
  if (minutes <= grace) return null;
  // Plus de retard « en cours » après la fin de journée (l'absence prend le relais).
  if (parts.hours >= 21) return null;
  return { kind: 'running', minutes, start: slot.startTime };
}
