// Carte qui apparait en haut a droite quand une notification arrive : la ou l'oeil regarde deja.
// Une seule carte a la fois ; elle se range dans la cloche apres 8 s (pause tant que la souris est dessus).
import { useEffect, useRef, useState } from 'react';
import type { NotificationKind } from '@kit-pulse/contracts';
import { Icon, type IconName } from './components.tsx';
import { openNotification, useNotifications } from './notificationsStore.tsx';

const SHOW_MS = 8_000;
export const NOTIFICATION_ICONS: Record<NotificationKind, IconName> = {
  TASK_ASSIGNED: 'tasks', TASK_UPDATED: 'tasks', JUSTIFICATION_SUBMITTED: 'review', JUSTIFICATION_DECIDED: 'review',
  MISSING_OUT: 'clock', ARRIVAL_TO_REVIEW: 'camera', ARRIVAL_REJECTED: 'camera', DEVICE_USED_BY_OTHER: 'monitor', PASSWORD_RESET: 'user',
  AGENDA_EVENT_ADDED: 'calendar', DEVICE_TO_APPROVE: 'monitor',
  LEAVE_REQUESTED: 'leave', LEAVE_DECIDED: 'leave', LEAVE_CANCELLED: 'leave',
  FACE_INVITE: 'camera', FACE_TO_REVIEW: 'camera', FACE_DECIDED: 'camera',
};

export function NotificationPeek({ onOpenAll }: { onOpenAll: () => void }) {
  const { fresh, dismissFresh, refresh } = useNotifications();
  const [hover, setHover] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef(0);
  const key = fresh.map((n) => n.id).join(',');

  useEffect(() => { setLeaving(false); }, [key]);
  useEffect(() => {
    if (!fresh.length || hover) return;
    timer.current = window.setTimeout(() => setLeaving(true), SHOW_MS);
    return () => window.clearTimeout(timer.current);
  }, [key, hover, fresh.length]);
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(dismissFresh, 220);
    return () => window.clearTimeout(t);
  }, [leaving, dismissFresh]);

  if (!fresh.length) return null;
  const one = fresh.length === 1 ? fresh[0]! : null;
  const close = () => setLeaving(true);
  return <div className={`peek${leaving ? ' is-leaving' : ''}`} role="status" aria-live="polite"
    onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}>
    <span className="peek-icon"><Icon name={one ? NOTIFICATION_ICONS[one.kind] : 'info'} size={18} /></span>
    <div className="peek-text">
      <strong>{one ? one.title : `${fresh.length} nouvelles notifications`}</strong>
      <span>{one ? one.body ?? '' : fresh.slice(0, 2).map((n) => n.title).join(' · ') + (fresh.length > 2 ? '…' : '')}</span>
      <div className="peek-actions">
        <button type="button" className="peek-go" onClick={() => { if (one) void openNotification(one, refresh); else onOpenAll(); dismissFresh(); }}>{one ? 'Voir' : 'Tout voir'}</button>
        <button type="button" className="peek-later" onClick={close}>Plus tard</button>
      </div>
    </div>
    <button type="button" className="peek-x" aria-label="Fermer" onClick={close}><Icon name="x" size={16} /></button>
  </div>;
}
