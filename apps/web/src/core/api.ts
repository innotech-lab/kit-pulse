// GELE : Alain.
import { localRef, noteServerTime, queueErrorReport, rememberError, requeueErrorReports, serverNow, SERVER_TIME_HEADER, takeErrorReports } from '@kit-pulse/contracts';
export class ApiError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
/** mock : donnees affichees en developpement tant que le backend repond 501. */
export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, opts: { body?: unknown; mock?: T } = {}): Promise<T> {
  const url = `/api${path}`;
  let res: Response;
  const sentAt = Date.now();
  try {
    res = await fetch(url, {
      method, credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-kitpulse': '1' },
      ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
    });
  } catch {
    const info = { code: 'OFFLINE', status: 0, message: 'Serveur injoignable.', ref: localRef(), method, path: path.split('?')[0], at: serverNow().toISOString() };
    rememberError(info); queueErrorReport(info); // signalé au serveur dès le retour du réseau
    throw new ApiError(0, 'OFFLINE', info.message);
  }
  // Heure du serveur : toutes les heures affichées en dépendent, pas de l'horloge du PC.
  noteServerTime(Number(res.headers.get(SERVER_TIME_HEADER)), sentAt);
  if (res.status === 501 && opts.mock !== undefined && import.meta.env.DEV) return opts.mock;
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* reponse non JSON */ }
  if (!res.ok) {
    const e = (json as { error?: { code: string; message: string; details?: unknown; ref?: string } } | null)?.error;
    const info = { code: e?.code ?? 'HTTP_ERROR', status: res.status, message: e?.message ?? `Erreur ${res.status}`, details: e?.details,
      ref: e?.ref ?? res.headers.get('X-Request-Ref') ?? undefined, method, path: path.split('?')[0], at: serverNow().toISOString() };
    rememberError(info); // la fenêtre d'erreur retrouve ainsi le type d'erreur
    throw new ApiError(info.status, info.code, info.message);
  }
  flushErrorReports();
  return json as T;
}

/** Envoie les échecs réseau mémorisés (sans passer par api() pour ne pas boucler). */
function flushErrorReports() {
  const reports = takeErrorReports(); if (!reports.length) return;
  fetch('/api/errors/client', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-kitpulse': '1' }, body: JSON.stringify({ reports }) })
    .then((r) => { if (!r.ok && r.status >= 500) requeueErrorReports(reports); }, () => requeueErrorReports(reports));
}
