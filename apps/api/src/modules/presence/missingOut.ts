// Depart oublie : 30 min apres la fin de journee, rappel a la personne, a la RH et a l'admin (une fois par jour et par personne).
// La journee reste « depart manquant » dans les rapports ; la RH corrige a la main si besoin.
import type { Ctx } from '../../core/context.ts';
import { notify, notifyRoles } from '../../core/notify.ts';
import { localParts } from '../../core/time.ts';

export const MISSING_OUT_DELAY_MIN = 30;
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function remindMissingOut(ctx: Ctx): number {
  const { date, time, weekday } = localParts(ctx.now(), ctx.config.timezone);
  const sched = ctx.db.prepare('SELECT end_time FROM work_schedule WHERE weekday = ?').get(weekday) as { end_time: string } | undefined;
  if (!sched || toMin(time) < toMin(sched.end_time) + MISSING_OUT_DELAY_MIN) return 0;
  const open = ctx.db.prepare(`SELECT u.id, u.full_name FROM users u WHERE u.is_active = 1 AND (
      SELECT p.type FROM punches p WHERE p.user_id = u.id AND p.work_date = ? AND p.review_status != 'REJECTED' ORDER BY p.at DESC, p.id DESC LIMIT 1) = 'IN'`).all(date) as { id: number; full_name: string }[];
  const already = ctx.db.prepare("SELECT 1 FROM notifications WHERE kind = 'MISSING_OUT' AND user_id = ? AND body LIKE ?");
  let sent = 0;
  for (const u of open) {
    if (already.get(u.id, `%${date}%`)) continue;
    notify(ctx, [u.id], { kind: 'MISSING_OUT', title: 'Vous n’avez pas pointé votre départ', body: `Journée du ${date} : pensez à pointer votre départ. Sinon, elle restera « départ manquant ».`, link: '#pointage' });
    notifyRoles(ctx, ['HR', 'ADMIN'], { kind: 'MISSING_OUT', title: `${u.full_name} n’a pas pointé son départ`, body: `Journée du ${date} · « départ manquant » dans les rapports, corrigeable à la main.`, link: '#presences' }, u.id);
    sent++;
  }
  return sent;
}
