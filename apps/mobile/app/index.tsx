import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, Vibration, View } from 'react-native';
import { Icon as Feather, type IconName } from '../src/icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ArrivalReview, Availability, FaceRequest, AvailabilityStatus, Justification, Leave, Notification, NotificationList, User } from '@kit-pulse/contracts';
import { api } from '../src/api';
import { ChangePassword, SessionLoading, SessionProvider, SignIn, useSession } from '../src/Auth';
import { Activity, Notifications } from '../src/Lists';
import { Tasks } from '../src/Tasks';
import { Presence } from '../src/Presence';
import { Agenda } from '../src/Agenda';
import { Dashboard } from '../src/Dashboard';
import { Leaves } from '../src/Leaves';
import { Punch } from '../src/Punch';
import { TabBar } from '../src/TabBar';
import { UpdateBanner } from '../src/UpdateBanner';
import { Admin } from '../src/Admin';
import { FaceReviews, MyFace } from '../src/MyFace';
import { STATUS_COLOR, STATUS_LABEL, Team } from '../src/Team';
import { NotificationPeek, NotificationsPanel } from '../src/NotificationsPanel';
import { onPushOpened, registerPush } from '../src/push';
import { Arrivals, Devices, Justifications } from '../src/Reviews';
import { Avatar, Button, Card, ErrorText, IconButton, ListItem, Logo, Notice, Row, Sheet, ThemeProvider, Touch, useTheme } from '../src/ui';
import { FestiveGarland, FestiveGreeting, FestiveSky, useFestive } from '../src/festive';
import { PermissionsGate } from '../src/Permissions';
import { startOfflineSync } from '../src/offlineQueue';
import { AppVersion } from '../src/UpdateBanner';

type Page = 'plus' | 'pointage' | 'dashboard' | 'tasks' | 'agenda' | 'conges' | 'activity' | 'notifications' | 'arrivees' | 'reviews' | 'reviews_team' | 'attendance' | 'presences' | 'devices' | 'admin' | 'equipe' | 'visage' | 'faces';
const labels: Record<Page, string> = { plus: 'Plus', pointage: 'Mon pointage', dashboard: 'Tableau de bord', tasks: 'Tâches', agenda: 'Agenda', conges: 'Congés', activity: 'Récap d’activité', notifications: 'Notifications', arrivees: 'Arrivées', reviews: 'Justifications', reviews_team: 'Justifications à traiter', attendance: 'Présences', presences: 'Présences équipe', devices: 'Appareils', admin: 'Administration', equipe: 'Équipe', visage: 'Mon visage', faces: 'Visages à valider' };
const icons: Partial<Record<Page, IconName>> = { pointage: 'clock', tasks: 'check-square', agenda: 'calendar', conges: 'sun', activity: 'bar-chart-2', attendance: 'clock', reviews: 'file-text', reviews_team: 'file-text', notifications: 'bell', dashboard: 'grid', arrivees: 'user-check', presences: 'users', devices: 'monitor', admin: 'settings', equipe: 'users', visage: 'camera', faces: 'camera' };
const roles: Record<User['role'], string> = { ADMIN: 'Administrateur', HR: 'Ressources humaines', COORDINATOR: 'Coordination', MEMBER: 'Membre' };
function pagesFor(user: User): Page[] {
  const mine: Page[] = user.role === 'ADMIN' ? [] : ['pointage', 'tasks', 'attendance'];
  const manager: Page[] = user.role === 'ADMIN' || user.role === 'HR' ? ['arrivees', 'reviews', 'reviews_team', 'presences', 'faces'] : [];
  return [...(user.role === 'ADMIN' ? ['dashboard' as Page] : mine), ...(user.role !== 'MEMBER' && user.role !== 'ADMIN' ? ['dashboard' as Page] : []), 'agenda', 'conges', 'equipe', ...(user.role === 'ADMIN' ? [] : ['visage' as Page]), 'activity', 'notifications', ...(user.role === 'MEMBER' || user.role === 'COORDINATOR' ? ['reviews' as Page] : []), ...manager, ...(user.role === 'ADMIN' ? ['admin' as Page] : [])];
}
function Home() {
  const { user, ready, logout } = useSession();
  const [pendingArrivals, setPendingArrivals] = useState(0), [pendingReviews, setPendingReviews] = useState(0), [pendingLeaves, setPendingLeaves] = useState(0), [pendingFaces, setPendingFaces] = useState(0);
  const [peek, setPeek] = useState<Notification | null>(null), [myStatus, setMyStatus] = useState<AvailabilityStatus | null>(null);
  const seen = useRef<number | null>(null);
  const insets = useSafeAreaInsets();
  const [justifyPrefill, setJustifyPrefill] = useState<{ kind: 'LATE' | 'ABSENCE'; date: string; key: number } | null>(null);
  const c = useTheme(), festive = useFestive(), [page, setPage] = useState<Page | null>(null), [unread, setUnread] = useState(0), [logoutError, setLogoutError] = useState('');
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
    calls.push(api<Availability[]>('GET', '/availability').then((rows) => setMyStatus(rows.find((r) => r.userId === user.id)?.status ?? null)));
    if (user.role === 'ADMIN' || user.role === 'HR') {
      calls.push(api<ArrivalReview[]>('GET', '/presence/reviews').then((rows) => setPendingArrivals(rows.filter((r) => r.reviewStatus === 'PENDING' && r.userId !== user.id).length)));
      calls.push(api<Justification[]>('GET', '/justifications').then((rows) => setPendingReviews(rows.filter((r) => r.status === 'PENDING' && r.userId !== user.id).length)));
      calls.push(api<Leave[]>('GET', '/leaves').then((rows) => setPendingLeaves(rows.filter((r) => r.status === 'PENDING' && r.userId !== user.id).length)));
      calls.push(api<FaceRequest[]>('GET', '/users/face/requests').then((rows) => setPendingFaces(rows.filter((r) => r.userId !== user.id).length)));
    } else { setPendingArrivals(0); setPendingReviews(0); setPendingLeaves(0); }
    await Promise.allSettled(calls);
  }, [user]);
  useEffect(() => { if (!user) seen.current = null; }, [user]);
  // Push du téléphone : jeton enregistré à la connexion, bannière touchée = page concernée.
  const nav = useRef<(link: string) => void>(() => {});
  useEffect(() => { if (!user || user.mustChangePassword) return; void registerPush(); return onPushOpened((link) => nav.current(link)); }, [user]);
  // Pointages faits sans réseau : envoyés tout seuls au retour de la connexion.
  useEffect(() => { if (!user || user.mustChangePassword) return; return startOfflineSync(); }, [user]);
  useEffect(() => { void refreshUnread(); const interval = setInterval(() => { if (AppState.currentState === 'active') void refreshUnread(); }, 20_000); const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refreshUnread(); }); return () => { clearInterval(interval); sub.remove(); }; }, [refreshUnread]);
  if (!ready) return <SessionLoading />;
  if (!user) return <SignIn />;
  if (user.mustChangePassword) return <ChangePassword />;
  const manager = user.role === 'ADMIN' || user.role === 'HR';
  const pages = pagesFor(user);
  // Barre du bas : 5 icônes, celle du milieu en bouton rond qui dépasse.
  // RH : elle pointe elle-même → « Mon pointage » au centre, tableau de bord en bouton flottant. Admin : tableau de bord au centre.
  // RH et coordination pointent elles-mêmes : tableau de bord en bouton flottant.
  const hr = user.role === 'HR' || user.role === 'COORDINATOR';
  const tabs: { page: Page; icon: IconName }[] = manager
    ? [{ page: 'arrivees', icon: 'user-check' }, { page: 'reviews_team', icon: 'file-text' }, hr ? { page: 'pointage', icon: 'clock' } : { page: 'dashboard', icon: 'grid' }, { page: 'conges', icon: 'sun' }, { page: 'agenda', icon: 'calendar' }]
    : [{ page: 'tasks', icon: 'check-square' }, { page: 'reviews', icon: 'file-text' }, { page: 'pointage', icon: 'clock' }, { page: 'conges', icon: 'sun' }, { page: 'agenda', icon: 'calendar' }];
  const visibleTabs = tabs.filter((t) => pages.includes(t.page));
  const home = tabs[2]!.page;
  const current = page && pages.includes(page) ? page : pages.includes(home) ? home : pages[0]!;
  const others = pages.filter((p) => !visibleTabs.some((t) => t.page === p) && p !== 'notifications' && !(hr && p === 'dashboard') && !(manager && p === 'reviews' && visibleTabs.some((t) => t.page === 'reviews_team')));
  function go(p: Page) { setPage(p); setLogoutError(''); setProfile(false); void refreshUnread(); }
  nav.current = (link: string) => navigate(link);
  function navigate(link: string) {
    const destination = link.replace(/^#/, '').split('/')[0] ?? '';
    if (link.startsWith('#visages') && pages.includes('faces')) { setPage('faces'); return; }
    if (destination === 'admin') { if (user?.role === 'ADMIN') setPage('admin'); else setLogoutError('Cette page d’administration n’est pas encore disponible sur mobile.'); return; }
    if (pages.includes(destination as Page)) setPage(destination as Page);
    else if (destination === 'arrivees' && pages.includes('pointage')) setPage('pointage');
    else setLogoutError('Cette page n’est pas disponible pour votre compte sur mobile.');
  }
  let content: React.ReactNode;
  switch (current) {
    case 'dashboard': content = <Dashboard user={user} />; break;
    case 'tasks': content = <Tasks user={user} />; break;
    case 'agenda': content = <Agenda user={user} />; break;
    case 'conges': content = <Leaves user={user} />; break;
    case 'activity': content = <Activity />; break;
    case 'notifications': content = <Notifications onNavigate={navigate} onUnread={setUnread} />; break;
    case 'arrivees': content = <Arrivals user={user} />; break;
    case 'reviews': content = <Justifications user={user} prefill={justifyPrefill} />; break;
    case 'reviews_team': content = <Justifications user={user} initialTeam />; break;
    case 'attendance': content = <Presence />; break;
    case 'presences': content = <Presence team />; break;
    case 'devices': content = <Devices />; break;
    case 'admin': content = <Admin />; break;
    case 'equipe': content = <Team user={user} onStatus={setMyStatus} />; break;
    case 'visage': content = <MyFace user={user} />; break;
    case 'faces': content = <FaceReviews user={user} />; break;
    case 'pointage': content = <Punch user={user} onFace={() => setPage('visage')} onJustify={(kind, date) => { setJustifyPrefill({ kind, date, key: Date.now() }); setPage('reviews'); }} />; break;
    default: content = null;
  }
  const count = (p: Page) => p === 'arrivees' ? pendingArrivals : p === 'reviews_team' ? pendingReviews : p === 'conges' ? pendingLeaves : p === 'faces' ? pendingFaces : 0;
  const Dot = ({ n, ring }: { n: number; ring: string }) => n > 0 ? <View style={{ position: 'absolute', right: -9, top: -6, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.accent, borderWidth: 2, borderColor: ring, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 9, fontWeight: '800' }}>{n > 99 ? '99+' : n}</Text></View> : null;
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    {/* En-tête : profil à gauche, notifications à droite */}
    <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', backgroundColor: c.bg }}>
      <View><IconButton icon="user" label={`Mon compte${myStatus ? ` · ${STATUS_LABEL[myStatus]}` : ''}`} onPress={() => setProfile(true)} />{myStatus && <View pointerEvents="none" style={{ position: 'absolute', right: 1, bottom: 1, width: 14, height: 14, borderRadius: 7, borderWidth: 2.5, borderColor: c.bg, backgroundColor: STATUS_COLOR[myStatus] }} />}</View>
      <View style={{ flex: 1, alignItems: 'center' }}>{festive && <Logo height={30} />}</View>
      <IconButton icon="bell" label="Notifications" badge={unread} onPress={() => setBell(true)} />
    </View>
    <FestiveGarland />
    <FestiveGreeting />
    <ListItem style={{ flex: 1 }} key={current} index={0}>{content}</ListItem>
    <FestiveSky />
    <ErrorText text={logoutError} />

    <TabBar bottom={Math.max(insets.bottom, 12)} floating={hr && pages.includes('dashboard') ? { key: 'dashboard', icon: 'grid', label: 'Tableau de bord' } : undefined} current={current} onSelect={(k) => go(k as Page)} tabs={visibleTabs.map((t, i) => ({ key: t.page, icon: t.icon, label: labels[t.page], count: count(t.page), center: i === 2 && t.page === home }))} />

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
      <AppVersion />
    </Sheet>
  </View>;
}
export default function Index() { return <SafeAreaProvider><ThemeProvider><View style={{ flex: 1, backgroundColor: '#f3f3f7' }}><PermissionsGate><SessionProvider><Home /></SessionProvider></PermissionsGate><UpdateBanner /></View></ThemeProvider></SafeAreaProvider>; }
