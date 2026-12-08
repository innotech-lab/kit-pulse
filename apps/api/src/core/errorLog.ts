// Journal des erreurs : retrouver une erreur signalée par sa référence (affichée dans la fenêtre d'erreur).
import { randomBytes } from 'node:crypto';
import type { Ctx } from './context.ts';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I : se lit et se dicte sans erreur
/** Référence courte, lisible à voix haute (6 caractères). */
export function newRef(): string { return Array.from(randomBytes(6), (b) => ALPHABET[b % ALPHABET.length]).join(''); }

export interface ErrorEntry {
  ref: string; source: 'server' | 'app' | 'web'; userId?: number | null; method?: string | null; path?: string | null;
  status?: number | null; code?: string | null; message?: string | null; detail?: string | null; client?: string | null; ip?: string | null; at?: string;
}
const cut = (v: string | null | undefined, n: number) => (v == null ? null : String(v).slice(0, n));

export function logError(ctx: Ctx, e: ErrorEntry): void {
  try {
    ctx.db.prepare('INSERT INTO error_log (ref, at, source, user_id, method, path, status, code, message, detail, client, ip) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      cut(e.ref, 20), e.at ?? ctx.now().toISOString(), e.source, e.userId ?? null, cut(e.method, 10), cut(e.path, 200), e.status ?? null,
      cut(e.code, 60), cut(e.message, 500), cut(e.detail, 4000), cut(e.client, 300), cut(e.ip, 60));
  } catch (err) { console.error('[error_log]', err); } // le journal ne doit jamais casser la réponse
}
