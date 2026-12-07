// GELE : Daniel. Sessions opaques, revocables immediatement (desactivation de compte).
import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import type { User } from '@kit-pulse/contracts';
import type { Ctx } from './context.ts';
const COOKIE = 'kp_session';
const hash = (t: string) => createHash('sha256').update(t).digest('hex');

export function toUser(r: Record<string, unknown>): User {
  return {
    id: r.id as number, badgeId: r.badge_id as string, email: r.email as string, fullName: r.full_name as string, role: r.role as User['role'],
    jobTitle: (r.job_title as string | null) ?? null, isActive: r.is_active === 1, mustChangePassword: r.must_change_password === 1,
  };
}
function readToken(req: Request): string | null {
  const m = /(?:^|;\s*)kp_session=([A-Za-z0-9_-]{20,})/.exec(req.headers.cookie ?? '');
  return m ? m[1]! : null;
}
/** L'app mobile s'annonce par cet en-tête : ses sessions durent ctx.config.mobileSessionDays et se prolongent seules. */
export const isMobileClient = (req: Request) => req.get('x-kitpulse-client') === 'mobile';
const lifetimeMs = (ctx: Ctx, mobile: boolean) => (mobile ? ctx.config.mobileSessionDays * 24 : ctx.config.sessionHours) * 3_600_000;
const setCookie = (ctx: Ctx, res: Response, token: string, maxAge: number) => res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: ctx.config.production, maxAge, path: '/' });

export function openSession(ctx: Ctx, res: Response, userId: number, mobile = false): void {
  const token = randomBytes(32).toString('base64url');
  const now = ctx.now(), maxAge = lifetimeMs(ctx, mobile);
  ctx.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString());
  ctx.db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(hash(token), userId, now.toISOString(), new Date(now.getTime() + maxAge).toISOString());
  setCookie(ctx, res, token, maxAge);
}
/**
 * App mobile : à chaque requête, une session valide est prolongée (au plus une fois par jour) pour durer encore
 * mobileSessionDays. Quelqu'un qui ouvre l'app régulièrement ne se reconnecte plus. Déconnexion et compte
 * désactivé coupent toujours la session immédiatement.
 */
export function renewMobileSession(ctx: Ctx, req: Request, res: Response): void {
  if (!isMobileClient(req)) return;
  const token = readToken(req);
  if (!token) return;
  const now = ctx.now(), maxAge = lifetimeMs(ctx, true), target = new Date(now.getTime() + maxAge).toISOString();
  const row = ctx.db.prepare('SELECT expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?').get(hash(token), now.toISOString()) as { expires_at: string } | undefined;
  if (!row || new Date(target).getTime() - new Date(row.expires_at).getTime() < 86_400_000) return;
  ctx.db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(target, hash(token));
  setCookie(ctx, res, token, maxAge);
}
export function closeSession(ctx: Ctx, req: Request, res: Response): void {
  const token = readToken(req);
  if (token) ctx.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
  res.clearCookie(COOKIE, { path: '/' });
}
export function closeAllSessions(ctx: Ctx, userId: number): void {
  ctx.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}
export function currentUser(ctx: Ctx, req: Request): User | null {
  const token = readToken(req);
  if (!token) return null;
  const row = ctx.db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1').get(hash(token), ctx.now().toISOString());
  return row ? toUser(row) : null;
}
