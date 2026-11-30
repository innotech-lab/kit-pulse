import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, Vibration, View } from 'react-native';
import { Icon as Feather, type IconName } from '../src/icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ArrivalReview, Justification, Leave, Notification, NotificationList, User } from '@kit-pulse/contracts';
import { api } from '../src/api';
import { ChangePassword, SessionLoading, SessionProvider, SignIn, useSession } from '../src/Auth';
import { Activity, Agenda, Dashboard, Notifications, PresenceHistory, Tasks } from '../src/Lists';
import { Leaves } from '../src/Leaves';
import { Punch } from '../src/Punch';
import { Admin } from '../src/Admin';
import { NotificationPeek, NotificationsPanel } from '../src/NotificationsPanel';
import { onPushOpened, registerPush } from '../src/push';
import { Arrivals, Devices, Justifications } from '../src/Reviews';
import { Avatar, Button, Card, IconButton, ListItem, Notice, Row, Sheet, ThemeProvider, Touch, useTheme } from '../src/ui';

type Page = 'plus' | 'pointage' | 'dashboard' | 'tasks' | 'agenda' | 'conges' | 'activity' | 'notifications' | 'arrivees' | 'reviews' | 'reviews_team' | 'attendance' | 'presences' | 'devices' | 'admin';
const labels: Record<Page, string> = { plus: 'Plus', pointage: 'Mon pointage', dashboard: 'Tableau de bord', tasks: 'Tâches', agenda: 'Agenda', conges: 'Congés', activity: 'Récap d’activité', notifications: 'Notifications', arrivees: 'Arrivées', reviews: 'Justifications', reviews_team: 'Justifications à traiter', attendance: 'Présences', presences: 'Présences équipe', devices: 'Appareils', admin: 'Administration' };
const icons: Partial<Record<Page, IconName>> = { pointage: 'clock', tasks: 'check-square', agenda: 'calendar', conges: 'sun', activity: 'bar-chart-2', attendance: 'clock', reviews: 'file-text', reviews_team: 'file-text', notifications: 'bell', dashboard: 'grid', arrivees: 'user-check', presences: 'users', devices: 'monitor', admin: 'settings' };
const roles: Record<User['role'], string> = { ADMIN: 'Administrateur', HR: 'Ressources humaines', COORDINATOR: 'Coordination', MEMBER: 'Membre' };
function pagesFor(user: User): Page[] {
  const mine: Page[] = user.role === 'ADMIN' ? [] : ['pointage', 'tasks', 'attendance'];
  const manager: Page[] = user.role === 'ADMIN' || user.role === 'HR' ? ['arrivees', 'reviews', 'reviews_team', 'presences'] : [];
  return [...(user.role === 'ADMIN' ? ['dashboard' as Page] : mine), ...(user.role !== 'MEMBER' && user.role !== 'ADMIN' ? ['dashboard' as Page] : []), 'agenda', 'conges', 'activity', 'notifications', ...(user.role === 'MEMBER' ? ['reviews' as Page] : []), ...manager, ...(user.role === 'ADMIN' ? ['admin' as Page] : [])];
}
function Home() {
  const { user, ready, logout } = useSession();
  const [pendingArrivals, setPendingArrivals] = useState(0), [pendingReviews, setPendingReviews] = useState(0), [pendingLeaves, setPendingLeaves] = useState(0);
  const [peek, setPeek] = useState<Notification | null>(null);
  const seen = useRef<number | null>(null);
  const insets = useSafeAreaInsets();
  const c = useTheme(), [page, setPage] = useState<Page | null>(null), [unread, setUnread] = useState(0), [logoutError, setLogoutError] = useState('');
  const [profile, setProfile] = useState(false), [bell, setBell] = useState(false);
  // Même logique que le web : vérification toutes les 20 s, carte « nouveauté » pour toute notification arrivée depuis la dernière fois.
  const refreshUnread = useCallback(async () => {
    if (!user || user.mustChangePassword) return;
    const calls: Promise<unknown>[] = [api<NotificationList>('GET', '/notifications').then((n) => {
      setUnread(n.unread);
      const top = n.items.reduce((m, x) => Math.max(m, x.id), 0);
      if (seen.current === null) { seen.current = top; return; }
      const fresh = n.items.filter((x) => !x.readAt && x.id > seen.current!);
      seen.current = Math.max(seen.current, top);
      if (fresh.length) { setPeek(fresh.reduce((a, b) => (b.id > a.id ? b : a))); Vibration.vibrate(40); }
    })];
    if (user.role === 'ADMIN' || user.role === 'HR') {
      calls.push(api<ArrivalReview[]>('GET', '/presence/reviews').then((rows) => setPendingArrivals(rows.filter((r) => r.reviewStatus === 'PENDING' && r.userId !== user.id).length)));
      calls.push(api<Justification[]>('GET', '/justifications').then((rows) => setPendingReviews(rows.filter((r) => r.status === 'PENDING' && r.userId !== user.id).length)));
      calls.push(api<Leave[]>('GET', '/leaves').then((rows) => setPendingLeaves(rows.filter((r) => r.status === 'PENDING' && r.userId !== user.id).length)));
    } else { setPendingArrivals(0); setPendingReviews(0); setPendingLeaves(0); }
    await Promise.allSettled(calls);
  }, [user]);
  useEffect(() => { if (!user) seen.current = null; }, [user]);
  // Push du téléphone : jeton enregistré à la connexion, bannière touchée = page concernée.
  const nav = useRef<(link: string) => void>(() => {});
  useEffect(() => { if (!user || user.mustChangePassword) return; void registerPush(); return onPushOpened((link) => nav.current(link)); }, [user]);
  useEffect(() => { void refreshUnread(); const interval = setInterval(() => { if (AppState.currentState === 'active') void refreshUnread(); }, 20_000); const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refreshUnread(); }); return () => { clearInterval(interval); sub.remove(); }; }, [refreshUnread]);
  if (!ready) return <SessionLoading />;
  if (!user) return <SignIn />;
  if (user.mustChangePassword) return <ChangePassword />;
  const manager = user.role === 'ADMIN' || user.role === 'HR';
  const pages = pagesFor(user);
  // Barre du bas : 5 icônes, celle du milieu en bouton rond qui dépasse.
  const tabs: { page: Page; icon: IconName }[] = manager
    ? [{ page: 'arrivees', icon: 'user-check' }, { page: 'reviews_team', icon: 'file-text' }, { page: 'dashboard', icon: 'grid' }, { page: 'conges', icon: 'sun' }, { page: 'agenda', icon: 'calendar' }]
    : [{ page: 'tasks', icon: 'check-square' }, { page: 'reviews', icon: 'file-text' }, { page: 'pointage', icon: 'clock' }, { page: 'conges', icon: 'sun' }, { page: 'agenda', icon: 'calendar' }];
  const visibleTabs = tabs.filter((t) => pages.includes(t.page));
  const home = tabs[2]!.page;
  const current = page && pages.includes(page) ? page : pages.includes(home) ? home : pages[0]!;
  const others = pages.filter((p) => !visibleTabs.some((t) => t.page === p) && p !== 'notifications');
  function go(p: Page) { setPage(p); setLogoutError(''); setProfile(false); void refreshUnread(); }
  nav.current = (link: string) => navigate(link);
  function navigate(link: string) {
    const destination = link.replace(/^#/, '').split('/')[0] ?? '';
    if (destination === 'admin') { if (user?.role === 'ADMIN') setPage('admin'); else setLogoutError('Cette page d’administration n’est pas encore disponible sur mobile.'); return; }
    if (pages.includes(destination as Page)) setPage(destination as Page);
    else if (destination === 'arrivees' && pages.includes('pointage')) setPage('pointage');
    else setLogoutError('Cette page n’est pas disponible pour votre compte sur mobile.');
  }
  let content: React.ReactNode;
  switch (current) {
    case 'pointage': content = <Punch user={user} />; break;
    case 'dashboard': content = <Dashboard user={user} />; break;
    case 'tasks': content = <Tasks />; break;
    case 'agenda': content = <Agenda user={user} />; break;
    case 'conges': content = <Leaves user={user} />; break;
    case 'activity': content = <Activity />; break;
    case 'notifications': content = <Notifications onNavigate={navigate} onUnread={setUnread} />; break;
    case 'arrivees': content = <Arrivals user={user} />; break;
    case 'reviews': content = <Justifications user={user} />; break;
    case 'reviews_team': content = <Justifications user={user} initialTeam />; break;
    case 'attendance': content = <PresenceHistory />; break;
    case 'presences': content = <PresenceHistory team />; break;
    case 'devices': content = <Devices />; break;
    case 'admin': content = <Admin />; break;
    default: content = null;
  }
  const count = (p: Page) => p === 'arrivees' ? pendingArrivals : p === 'reviews_team' ? pendingReviews : p === 'conges' ? pendingLeaves : 0;
  const Dot = ({ n, ring }: { n: number; ring: string }) => n > 0 ? <View style={{ position: 'absolute', right: -9, top: -6, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.accent, borderWidth: 2, borderColor: ring, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 9, fontWeight: '800' }}>{n > 99 ? '99+' : n}</Text></View> : null;
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    {/* En-tête : profil à gauche, notifications à droite */}
    <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', backgroundColor: c.bg }}>
      <Touch label="Mon compte" onPress={() => setProfile(true)} style={{ borderRadius: 24 }}><Avatar name={user.fullName} size={44} /></Touch>
      <View style={{ flex: 1 }} />
      <IconButton icon="bell" label="Notifications" badge={unread} onPress={() => setBell(true)} />
    </View>
    <ListItem style={{ flex: 1 }} key={current} index={0}>{content}</ListItem>
    {logoutError ? <View style={{ position: 'absolute', left: 20, right: 20, bottom: Math.max(insets.bottom, 12) + 96 }}><Notice text={logoutError} tone="danger" /></View> : null}

    {/* Barre du bas : icônes seules, bouton central en relief */}
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, 12), alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: 30, height: 64, paddingHorizontal: 8, width: '92%', maxWidth: 480, shadowColor: '#16162a', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 10 }}>
        {visibleTabs.map((tab, i) => {
          const selected = tab.page === current;
          if (i === 2 && tab.page === home) return <View key={tab.page} style={{ flex: 1, alignItems: 'center' }}>
            <Touch selected={selected} label={labels[tab.page]} onPress={() => go(tab.page)} style={{ width: 66, height: 66, borderRadius: 33, marginTop: -40, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 6, borderColor: c.bg, shadowColor: c.accent, shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 12 }}>
              <Feather name={tab.icon} size={26} color="#fff" />
            </Touch>
          </View>;
          return <Touch key={tab.page} selected={selected} label={labels[tab.page]} onPress={() => go(tab.page)} style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center' }}>
            <View><Feather name={tab.icon} size={23} color={selected ? c.accent : c.muted} strokeWidth={selected ? 2.4 : 2} /><Dot n={count(tab.page)} ring={c.surface} /></View>
            <View style={{ marginTop: 6, width: 5, height: 5, borderRadius: 3, backgroundColor: selected ? c.accent : 'transparent' }} />
          </Touch>;
        })}
      </View>
    </View>

    <NotificationPeek item={peek} onClose={() => setPeek(null)} onOpen={(n) => { setPeek(null); void api('POST', `/notifications/${n.id}/read`).catch(() => {}).finally(() => void refreshUnread()); if (n.link) navigate(n.link); }} />
    <NotificationsPanel visible={bell} onClose={() => setBell(false)} onNavigate={navigate} onUnread={setUnread} />
    {/* Fiche profil : nom, équipe, autres pages, déconnexion */}
    <Sheet visible={profile} title="Mon compte" onClose={() => setProfile(false)}>
      <Card tone="accent" style={{ alignItems: 'center', paddingVertical: 26, gap: 10, overflow: 'hidden' }}>
        <View pointerEvents="none" style={{ position: 'absolute', right: -50, top: -60, width: 180, height: 180, borderRadius: 90, borderWidth: 24, borderColor: 'rgba(255,255,255,0.10)' }} />
        <Avatar name={user.fullName} size={76} onDark />
        <View style={{ alignItems: 'center', gap: 2 }}><Text style={{ color: '#fff', fontSize: 20, fontWeight: '700' }}>{user.fullName}</Text><Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14 }}>{user.jobTitle ?? roles[user.role]}</Text></View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}><Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{roles[user.role]}</Text></View>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}><Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{user.badgeId}</Text></View>
        </View>
      </Card>
      {others.length > 0 && <Card style={{ paddingVertical: 4, gap: 0 }}>{others.map((p, i) => <Row key={p} icon={icons[p] ?? 'circle'} title={labels[p]} count={count(p)} onPress={() => go(p)} last={i === others.length - 1} />)}</Card>}
      <Button title="Se déconnecter" icon="log-out" secondary onPress={() => void logout().then(() => { setProfile(false); setPage(null); }).catch((e: Error) => setLogoutError(e.message))} />
    </Sheet>
  </View>;
}
export default function Index() { return <SafeAreaProvider><ThemeProvider><View style={{ flex: 1, backgroundColor: '#f3f3f7' }}><SessionProvider><Home /></SessionProvider></View></ThemeProvider></SafeAreaProvider>; }
