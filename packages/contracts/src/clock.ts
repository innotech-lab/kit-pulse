// Horloge commune du web et de l'app : l'heure du SERVEUR, à l'heure de Bujumbura, quel que soit le réglage de
// l'appareil. Un PC en retard d'une heure ou réglé sur un autre fuseau affiche donc la même heure que tout le monde.
// - L'API envoie son heure dans chaque réponse (en-tête X-Server-Time) ; le client appelle noteServerTime().
// - Bujumbura est à UTC+2 toute l'année (pas d'heure d'été) : décalage fixe, sans dépendre des fuseaux de l'appareil.
// Le serveur, lui, enregistre toujours sa propre heure : ces fonctions ne servent qu'à l'affichage et aux calculs d'écran.

export const SITE_TIMEZONE = 'Africa/Bujumbura';
const SITE_OFFSET_MS = 2 * 60 * 60 * 1000;
export const SERVER_TIME_HEADER = 'X-Server-Time';

let offsetMs = 0;
/** À appeler à chaque réponse de l'API : heure du serveur (ms) et heures locales d'envoi et de réception. */
export function noteServerTime(serverMs: number, sentAt: number, receivedAt: number = Date.now()): void {
  if (!Number.isFinite(serverMs) || serverMs <= 0) return;
  offsetMs = serverMs + (receivedAt - sentAt) / 2 - receivedAt; // le serveur a répondu à mi-chemin
}
/** Écart entre l'horloge de l'appareil et celle du serveur (ms, positif si l'appareil retarde). */
export const clockOffset = () => offsetMs;

/** Maintenant, à l'heure du serveur. */
export const serverNow = () => new Date(Date.now() + offsetMs);

const toDate = (x: Date | string | number) => (x instanceof Date ? x : new Date(x));
/** Date « décalée » dont les champs UTC sont l'heure murale de Bujumbura. */
const wall = (x: Date | string | number) => new Date(toDate(x).getTime() + SITE_OFFSET_MS);
const pad = (n: number) => String(n).padStart(2, '0');

export interface SiteParts { year: number; month: number; day: number; hours: number; minutes: number; seconds: number; /** 1 = lundi … 7 = dimanche */ weekday: number }
/** Heure murale de Bujumbura d'un instant. */
export function siteParts(x: Date | string | number = serverNow()): SiteParts {
  const w = wall(x);
  return { year: w.getUTCFullYear(), month: w.getUTCMonth() + 1, day: w.getUTCDate(), hours: w.getUTCHours(), minutes: w.getUTCMinutes(), seconds: w.getUTCSeconds(), weekday: w.getUTCDay() || 7 };
}
/** Jour local (AAAA-MM-JJ) d'un instant ; par défaut aujourd'hui. */
export function siteDay(x: Date | string | number = serverNow()): string { const p = siteParts(x); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; }
/** « 08:05 » (24 h). */
export function siteTime(x: Date | string | number, seconds = false): string { const p = siteParts(x); return `${pad(p.hours)}:${pad(p.minutes)}${seconds ? `:${pad(p.seconds)}` : ''}`; }
/** Minutes écoulées depuis minuit, à Bujumbura. */
export function siteMinutes(x: Date | string | number = serverNow()): number { const p = siteParts(x); return p.hours * 60 + p.minutes + p.seconds / 60; }
/** Instant correspondant à une heure murale de Bujumbura (« 2026-12-01 », « 08:00 »). */
export function siteInstant(day: string, time = '00:00'): Date {
  const [y, mo, d] = day.split('-').map(Number) as [number, number, number];
  const [h, mi] = time.split(':').map(Number) as [number, number];
  return new Date(Date.UTC(y, mo - 1, d, h, mi) - SITE_OFFSET_MS);
}
/** Ajoute n jours à un jour local (AAAA-MM-JJ). */
export function addSiteDays(day: string, n: number): string { return siteDay(new Date(siteInstant(day, '12:00').getTime() + n * 86_400_000)); }
/** Lundi de la semaine d'un jour local. */
export function siteMonday(day: string = siteDay()): string { return addSiteDays(day, 1 - siteParts(siteInstant(day, '12:00')).weekday); }
/** Mise en forme française d'un instant à l'heure de Bujumbura (ex. { weekday: 'long', day: 'numeric', month: 'long' }). */
export function siteFormat(x: Date | string | number, options: Intl.DateTimeFormatOptions): string {
  return wall(x).toLocaleString('fr-FR', { ...options, timeZone: 'UTC', hour12: false });
}
/** Pour les calendriers qui raisonnent en champs locaux (getDate, setDate…) : une Date dont les champs LOCAUX
 *  valent l'heure murale de Bujumbura à l'heure du serveur. Ne pas l'envoyer au serveur ni la comparer à un instant. */
export function siteLocalNow(): Date { const p = siteParts(); return new Date(p.year, p.month - 1, p.day, p.hours, p.minutes, p.seconds); }
