// Francis. Coquille : menu groupe (mon travail / equipe), compte en bas.
import { useState, type ReactNode } from 'react';
import type { User } from '@kit-pulse/contracts';
import { Avatar, Icon, IconButton, type IconName } from './components.tsx';
import { Notifications } from './Notifications.tsx';
import { NotificationPeek } from './NotificationPeek.tsx';
import { NotificationsProvider, useNotifications } from './notificationsStore.tsx';
import { InstallApp, InstallProposal } from './InstallApp.tsx';
import { FestiveBanner, LogoDecor } from './festive.tsx';
import { KitHubLogo } from './KitHubLogo.tsx';

interface Props { user: User; items: { path: string; label: string }[]; active: string; onLogout: () => Promise<void>; children: ReactNode }
const ICONS: Record<string, IconName> = { pointage: 'clock', tasks: 'tasks', agenda: 'calendar', attendance: 'attendance', equipe: 'team', dashboard: 'dashboard', reviews: 'review', arrivees: 'camera', admin: 'admin', conges: 'leave', recap: 'attendance' };
const MINE = new Set(['pointage', 'tasks', 'agenda', 'attendance']);
/** Pages personnelles pour l'equipe, de suivi (groupe Equipe) pour les RH et l'administration. */
const MINE_UNLESS_MANAGER = new Set(['conges', 'recap']);
const ROLE: Record<User['role'], string> = { ADMIN: 'Admin', HR: 'RH', COORDINATOR: 'Coordination', MEMBER: 'Membre' };

export function Layout(props: Props) {
  return <NotificationsProvider user={props.user}><Shell {...props} /></NotificationsProvider>;
}

function Shell({ user, items, active, onLogout, children }: Props) {
  const { countFor } = useNotifications();
  const [panel, setPanel] = useState(false);
  // Conges : « Mon travail » pour l'equipe ; page de gestion (groupe Equipe) pour les RH et l'administration.
  const manager = user.role === 'ADMIN' || user.role === 'HR';
  const mine = (path: string) => (MINE.has(path) || (MINE_UNLESS_MANAGER.has(path) && !manager)) && !(user.role === 'ADMIN' && path === 'agenda');
  const groups = [
    { label: 'Mon travail', items: items.filter((i) => mine(i.path)) },
    { label: 'Équipe', items: items.filter((i) => !mine(i.path)) },
  ].filter((g) => g.items.length);
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand"><span className="logo-box"><KitHubLogo full={false} /><LogoDecor full={false} /></span><span className="brand-name">Pulse</span></div>
        <nav aria-label="Menu principal">
          {groups.map((g) => <div key={g.label}>
            <div className="nav-label">{g.label}</div>
            <div className="nav-group">
              {g.items.map((i) => <a key={i.path} className="nav-link" href={`#${i.path}`} aria-current={i.path === active ? 'page' : undefined}>
                <Icon name={ICONS[i.path] ?? 'dashboard'} size={18} />{i.label}
                {countFor(i.path) > 0 && <span className="nav-badge" aria-label={`${countFor(i.path)} en attente`}>{countFor(i.path)}</span>}
              </a>)}
            </div>
          </div>)}
        </nav>
        <InstallApp />
        <div className="me">
          <Avatar name={user.fullName} />
          <div className="me-text"><strong>{user.fullName}</strong><span>{user.badgeId} · {ROLE[user.role]}</span></div>
          <Notifications open={panel} setOpen={setPanel} />
          <IconButton icon="logout" label="Se déconnecter" onClick={() => { void onLogout(); }} />
        </div>
      </aside>
      <main><FestiveBanner />{children}</main>
      <NotificationPeek onOpenAll={() => setPanel(true)} />
      <InstallProposal />
    </div>
  );
}
