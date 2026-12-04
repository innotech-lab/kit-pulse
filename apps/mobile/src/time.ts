import { siteTime } from '@kit-pulse/contracts';
export const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/** Heure d'un instant, à Bujumbura (jamais le fuseau ni l'horloge du téléphone). */
export const time = (iso: string) => siteTime(iso);
export const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
export const duration = (minutes: number) => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
export function shiftDate(date: Date, n: number) { const next = new Date(date); next.setDate(next.getDate() + n); return next; }
