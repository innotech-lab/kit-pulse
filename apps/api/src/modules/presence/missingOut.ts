// Depart oublie. Personne ne travaille apres 21:00 (heure limite).
// 1) 30 min apres la fin de journee : rappel a la personne seule (elle peut etre en heures sup).
// 2) A 21:00, si la journee est toujours ouverte : la personne, la RH et l'admin sont prevenus.
// La journee reste « depart manquant » dans les rapports ; la RH corrige a la main si besoin.
import type { Ctx } from '../../core/context.ts';
import { notify, notifyRoles } from '../../core/notify.ts';
import { localParts } from '../../core/time.ts';

export const MISSING_OUT_DELAY_MIN = 30;
export const DAY_LIMIT = '21:00';
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function remindMissingOut(ctx: Ctx): number {
  const { date, time, weekday } = localParts(ctx.now(), ctx.config.timezone);
  const sched = ctx.db.prepare('SELECT end_time FROM work_schedule WHERE weekday = ?').get(weekday) as { end_time: string } | undefined;
  const now = toMin(time);
  const remind = !!sched && now >= toMin(sched.end_time) + MISSING_OUT_DELAY_MIN;
  const limit = now >= toMin(DAY_LIMIT);
  if (!remind && !limit) return 0;
  const open = ctx.db.prepare(`SELECT u.id, u.full_name FROM users u WHERE u.is_active = 1 AND (
      SELECT p.type FROM punches p WHERE p.user_id = u.id AND p.work_date = ? AND p.review_status != 'REJECTED' ORDER BY p.at DESC, p.id DESC LIMIT 1) = 'IN'`).all(date) as { id: number; full_name: string }[];
  const sentTo = ctx.db.prepare("SELECT 1 FROM notifications WHERE kind = 'MISSING_OUT' AND user_id = ? AND body LIKE ?");
  let sent = 0;
  for (const u of open) {
    if (remind && !limit && !sentTo.get(u.id, `%${date}%rappel%`)) {
      notify(ctx, [u.id], { kind: 'MISSING_OUT', title: 'Pensez à pointer votre départ', body: `Journée du ${date} : rappel. Ignorez si vous êtes encore au travail (jusqu’à ${DAY_LIMIT} au plus tard).`, link: '#pointage' });
      sent++;
    }
    if (limit && !sentTo.get(u.id, `%${date}%manquant%`)) {
      notify(ctx, [u.id], { kind: 'MISSING_OUT', title: 'Départ non pointé', body: `Journée du ${date} : départ manquant. Signalez votre heure de départ à la RH.`, link: '#pointage' });
      notifyRoles(ctx, ['HR', 'ADMIN'], { kind: 'MISSING_OUT', title: `${u.full_name} n’a pas pointé son départ`, body: `Journée du ${date} · départ manquant dans les rapports, corrigeable à la main.`, link: '#presences' }, u.id);
      sent++;
    }
  }
  return sent;
}
