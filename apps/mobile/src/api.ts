import { localRef, noteServerTime, queueErrorReport, rememberError, requeueErrorReports, serverNow, SERVER_TIME_HEADER, takeErrorReports, type User } from '@kit-pulse/contracts';

const configured = process.env.EXPO_PUBLIC_API_URL?.trim() || 'https://pulse.kit-hub.com';
export const apiBase = configured.replace(/\/+$/, '').replace(/\/api$/, '');

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
let expired: (() => void) | undefined;
export function onSessionExpired(callback: (() => void) | undefined) { expired = callback; }

/** Les cookies httpOnly sont gérés par la pile réseau native, pas exposés au JavaScript. */
export async function api<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let response: Response;
  const sentAt = Date.now();
  const send = () => fetch(`${apiBase}/api${path}`, {
    method, credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-KitPulse': '1', 'X-KitPulse-Client': 'mobile' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    // Android garde des connexions ouvertes que le réseau a pu couper en silence : la 1re requête échoue alors
    // malgré une bonne connexion. Une seconde tentative, sur une connexion neuve, passe presque toujours.
    try { response = await send(); } catch { await new Promise((r) => setTimeout(r, 700)); response = await send(); }
  } catch {
    const message = 'Serveur inaccessible. Vérifiez votre connexion.';
    const info = { code: 'OFFLINE', status: 0, message, ref: localRef(), method, path: path.split('?')[0], at: serverNow().toISOString() };
    rememberError(info); queueErrorReport(info); // signalé au serveur dès le retour du réseau
    throw new ApiError(0, 'OFFLINE', message);
  }
  // Heure du serveur : toutes les heures affichées en dépendent, pas de l'horloge du téléphone.
  noteServerTime(Number(response.headers.get(SERVER_TIME_HEADER)), sentAt);
  const text = await response.text();
  let result: unknown = null;
  try { result = text ? JSON.parse(text) : null; } catch { /* Une réponse inattendue reste une erreur HTTP. */ }
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') expired?.();
    const error = (result as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    const error2 = error as { ref?: string } | undefined;
    const info = { code: error?.code ?? 'HTTP_ERROR', status: response.status, message: error?.message ?? `Erreur ${response.status}`, details: error?.details,
      ref: error2?.ref ?? response.headers.get('X-Request-Ref') ?? undefined, method, path: path.split('?')[0], at: serverNow().toISOString() };
    rememberError(info); // la fenêtre d'erreur retrouve ainsi le type d'erreur
    throw new ApiError(info.status, info.code, info.message);
  }
  flushErrorReports();
  return result as T;
}

/** Envoie les échecs réseau mémorisés (sans passer par api() pour ne pas boucler). */
function flushErrorReports() {
  const reports = takeErrorReports(); if (!reports.length) return;
  fetch(`${apiBase}/api/errors/client`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-KitPulse': '1', 'X-KitPulse-Client': 'mobile' }, body: JSON.stringify({ reports }) })
    .then((r) => { if (!r.ok && r.status >= 500) requeueErrorReports(reports); }, () => requeueErrorReports(reports));
}
export const login = (email: string, password: string) => api<User>('POST', '/auth/login', { email, password });
