// V2-L6 : creer des notifications depuis n'importe quel module. Lecture et UI : modules/notifications (lot 6).
import type { NotificationKind } from '@kit-pulse/contracts';
import type { Ctx } from './context.ts';

export interface NotifyInput { kind: NotificationKind; title: string; body?: string | null; link?: string | null }

/** Notifie des comptes precis (les inactifs sont ignores). */
export function notify(ctx: Ctx, userIds: number[], n: NotifyInput): void {
  const ids = [...new Set(userIds)].filter((id) => Number.isInteger(id) && id > 0);
  if (!ids.length) return;
  const active = new Set((ctx.db.prepare(`SELECT id FROM users WHERE is_active = 1 AND id IN (${ids.map(() => '?').join(',')})`).all(...ids) as { id: number }[]).map((r) => r.id));
  const insert = ctx.db.prepare('INSERT INTO notifications (user_id, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?)');
  const at = ctx.now().toISOString();
  for (const id of ids) if (active.has(id)) insert.run(id, n.kind, n.title, n.body ?? null, n.link ?? null, at);
  sendPush(ctx, [...active], n);
}

/** Envoie aussi la notification sur les téléphones (service push d'Expo), sans bloquer la requête.
 *  En production, ou en démo avec PUSH_ENABLED=true : les tests n'appellent jamais le réseau. */
function sendPush(ctx: Ctx, userIds: number[], n: NotifyInput): void {
  if (!ctx.config.pushEnabled || !userIds.length) return;
  const rows = ctx.db.prepare(`SELECT token, user_id FROM push_tokens WHERE user_id IN (${userIds.map(() => '?').join(',')})`).all(...userIds) as { token: string; user_id: number }[];
  if (!rows.length) return;
  const unread = new Map((ctx.db.prepare(`SELECT user_id, COUNT(*) AS n FROM notifications WHERE read_at IS NULL AND user_id IN (${userIds.map(() => '?').join(',')}) GROUP BY user_id`).all(...userIds) as { user_id: number; n: number }[]).map((r) => [r.user_id, r.n]));
  const messages = rows.map((r) => ({ to: r.token, title: n.title, body: n.body ?? undefined, sound: 'default', priority: 'high', channelId: 'default', badge: unread.get(r.user_id) ?? 1, data: { link: n.link ?? null } }));
  void fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(messages) })
    .then(async (res) => {
      // Jetons de téléphones désinstallés ou déconnectés : on les oublie.
      const result = await res.json().catch(() => null) as { data?: { status: string; details?: { error?: string } }[] } | null;
      result?.data?.forEach((d, i) => { if (d.status === 'error' && d.details?.error === 'DeviceNotRegistered') ctx.db.prepare('DELETE FROM push_tokens WHERE token = ?').run(messages[i]!.to); });
    })
    .catch(() => { /* push indisponible : la notification reste visible dans l'app */ });
}

/** Notifie tous les comptes actifs d'un ou plusieurs roles (ex. la RH), sauf eventuellement l'auteur de l'action. */
export function notifyRoles(ctx: Ctx, roles: string[], n: NotifyInput, exceptUserId?: number): void {
  const ids = (ctx.db.prepare(`SELECT id FROM users WHERE is_active = 1 AND role IN (${roles.map(() => '?').join(',')})`).all(...roles) as { id: number }[])
    .map((r) => r.id).filter((id) => id !== exceptUserId);
  notify(ctx, ids, n);
}
