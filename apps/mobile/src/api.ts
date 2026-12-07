import { noteServerTime, SERVER_TIME_HEADER, type User } from '@kit-pulse/contracts';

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
  try {
    response = await fetch(`${apiBase}/api${path}`, {
      method, credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-KitPulse': '1', 'X-KitPulse-Client': 'mobile' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch { throw new ApiError(0, 'OFFLINE', 'Serveur inaccessible. Vérifiez votre connexion et l’adresse de l’API.'); }
  // Heure du serveur : toutes les heures affichées en dépendent, pas de l'horloge du téléphone.
  noteServerTime(Number(response.headers.get(SERVER_TIME_HEADER)), sentAt);
  const text = await response.text();
  let result: unknown = null;
  try { result = text ? JSON.parse(text) : null; } catch { /* Une réponse inattendue reste une erreur HTTP. */ }
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') expired?.();
    const error = (result as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(response.status, error?.code ?? 'HTTP_ERROR', error?.message ?? `Erreur ${response.status}`);
  }
  return result as T;
}
export const login = (email: string, password: string) => api<User>('POST', '/auth/login', { email, password });
