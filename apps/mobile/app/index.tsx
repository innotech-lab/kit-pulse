import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { NotificationList, User } from '@kit-pulse/contracts';
import { api } from '../src/api';
import { ChangePassword, SessionLoading, SessionProvider, SignIn, useSession } from '../src/Auth';
import { Activity, Agenda, Dashboard, Notifications, PresenceHistory, Tasks } from '../src/Lists';
import { Leaves } from '../src/Leaves';
import { Punch } from '../src/Punch';
import { Arrivals, Devices, Justifications } from '../src/Reviews';
import { ListItem, ThemeProvider, useTheme } from '../src/ui';

type Page = 'plus' | 'pointage' | 'dashboard' | 'tasks' | 'agenda' | 'conges' | 'activity' | 'notifications' | 'arrivees' | 'reviews' | 'attendance' | 'presences' | 'devices';
const labels: Record<Page, string> = { plus: 'Plus', pointage: 'Pointage', dashboard: 'Tableau de bord', tasks: 'Tâches', agenda: 'Agenda', conges: 'Congés', activity: 'Récap', notifications: 'Notifications', arrivees: 'Arrivées', reviews: 'Justifications', attendance: 'Présences', presences: 'Présences équipe', devices: 'Appareils' };
const icons: Partial<Record<Page, keyof typeof Feather.glyphMap>> = { activity: 'bar-chart-2', attendance: 'clock', reviews: 'file-text', notifications: 'bell', dashboard: 'grid', arrivees: 'user-check', presences: 'users', devices: 'monitor' };
const roles: Record<User['role'], string> = { ADMIN: 'Administrateur', HR: 'Ressources humaines', COORDINATOR: 'Coordination', MEMBER: 'Membre' };
function pagesFor(user: User): Page[] {
  const mine: Page[] = user.role === 'ADMIN' ? [] : ['pointage', 'tasks', 'attendance'];
  const manager: Page[] = user.role === 'ADMIN' || user.role === 'HR' ? ['arrivees', 'reviews', 'presences'] : [];
  return [...(user.role === 'ADMIN' ? ['dashboard' as Page] : mine), ...(user.role !== 'MEMBER' && user.role !== 'ADMIN' ? ['dashboard' as Page] : []), 'agenda', 'conges', 'activity', 'notifications', ...(user.role === 'MEMBER' ? ['reviews' as Page] : []), ...manager, ...(user.role === 'ADMIN' ? ['devices' as Page] : [])];
}
function Home() {
  const { user, ready, logout } = useSession();
  const [refreshing, setRefreshing] = useState(false);
  const c = useTheme(), [page, setPage] = useState<Page | null>(null), [unread, setUnread] = useState(0), [logoutError, setLogoutError] = useState('');
  const refreshUnread = useCallback(() => { if (user && !user.mustChangePassword) void api<NotificationList>('GET', '/notifications').then((n) => setUnread(n.unread)).catch(() => {}); }, [user]);
  useEffect(() => { refreshUnread(); const interval = setInterval(() => { if (AppState.currentState === 'active') refreshUnread(); }, 45_000); const sub = AppState.addEventListener('change', (state) => { if (state === 'active') refreshUnread(); }); return () => { clearInterval(interval); sub.remove(); }; }, [refreshUnread]);
  if (!ready) return <SessionLoading />;
  if (!user) return <SignIn />;
  if (user.mustChangePassword) return <ChangePassword />;
  const pages = pagesFor(user), current = page === 'plus' ? 'plus' : page && pages.includes(page) ? page : pages[0]!;
  function navigate(link: string) {
    const destination = link.replace(/^#/, '').split('/')[0] ?? '';
    if (destination === 'admin') { if (user?.role === 'ADMIN' && link.startsWith('#admin/devices')) setPage('devices'); else setLogoutError('Cette page d’administration n’est pas encore disponible sur mobile.'); return; }
    if (pages.includes(destination as Page)) setPage(destination as Page);
    else if (destination === 'arrivees' && pages.includes('pointage')) setPage('pointage');
    else setLogoutError('Cette page n’est pas disponible pour votre compte sur mobile.');
  }
  let content: React.ReactNode;
  switch (current) {
    case 'plus': content = <ScrollView contentContainerStyle={{ padding: 20, gap: 8, width: '100%', maxWidth: 480, alignSelf: 'center', flexGrow: 1 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); if (user) void api<NotificationList>('GET', '/notifications').then((n) => setUnread(n.unread)).finally(() => setRefreshing(false)).catch(() => {}); else setRefreshing(false); }} />}><Text accessibilityRole="header" style={{ color: c.text, fontSize: 24, fontWeight: '600' }}>{user.fullName}</Text><Text style={{ color: c.muted, fontSize: 14, marginBottom: 16 }}>{roles[user.role]}</Text>{(['activity', 'attendance', 'reviews', 'notifications', 'dashboard', 'arrivees', 'presences', 'devices'] as Page[]).filter((name) => pages.includes(name)).map((name, index) => <ListItem key={name} index={index}><Pressable accessibilityRole="button" onPress={() => { setPage(name); setLogoutError(''); }} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 16, borderBottomWidth: 1, borderColor: c.line }}><Feather name={icons[name] ?? 'circle'} size={20} color={c.muted} /><Text style={{ color: c.text, flex: 1 }}>{labels[name]}</Text>{name === 'notifications' && unread > 0 && <Text style={{ color: c.onAccent, backgroundColor: c.accent, overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, fontSize: 12 }}>{unread}</Text>}<Feather name="chevron-right" size={20} color={c.muted} /></Pressable></ListItem>)}<View style={{ flex: 1, minHeight: 24 }} /><Pressable accessibilityRole="button" onPress={() => void logout().then(() => setPage(null)).catch((e: Error) => setLogoutError(e.message))} style={{ minHeight: 52, justifyContent: 'center' }}><Text style={{ color: c.danger }}>Se déconnecter</Text></Pressable>{logoutError ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{logoutError}</Text> : null}</ScrollView>; break;
    case 'pointage': content = <Punch user={user} />; break;
    case 'dashboard': content = <Dashboard user={user} />; break;
    case 'tasks': content = <Tasks />; break;
    case 'agenda': content = <Agenda user={user} />; break;
    case 'conges': content = <Leaves user={user} />; break;
    case 'activity': content = <Activity />; break;
    case 'notifications': content = <Notifications onNavigate={navigate} onUnread={setUnread} />; break;
    case 'arrivees': content = <Arrivals user={user} />; break;
    case 'reviews': content = <Justifications user={user} />; break;
    case 'attendance': content = <PresenceHistory />; break;
    case 'presences': content = <PresenceHistory team />; break;
    case 'devices': content = <Devices />; break;
  }
  const tabs = ([{ page: 'pointage', icon: 'clock' }, { page: 'tasks', icon: 'check-square' }, { page: 'agenda', icon: 'calendar' }, { page: 'conges', icon: 'sun' }, { page: 'plus', icon: 'more-horizontal' }] as { page: Page; icon: keyof typeof Feather.glyphMap }[]).filter((tab) => tab.page === 'plus' || pages.includes(tab.page));
  return <View style={{ flex: 1, backgroundColor: c.bg }}><ListItem style={{ flex: 1 }} key={current} index={0}>{content}</ListItem><View style={{ flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.line }}>{tabs.map((tab) => { const selected = tab.page === current || (tab.page === 'plus' && !['pointage', 'tasks', 'agenda', 'conges'].includes(current)); return <Pressable key={tab.page} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { setPage(tab.page); setLogoutError(''); }} style={{ flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 3 }}><View><Feather name={tab.icon} size={21} color={selected ? c.accent : c.muted} />{tab.page === 'plus' && unread > 0 && <View style={{ position: 'absolute', right: -9, top: -5, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.onAccent, fontSize: 10, fontWeight: '600' }}>{unread > 99 ? '99+' : unread}</Text></View>}</View><Text style={{ color: selected ? c.accent : c.muted, fontSize: 11 }}>{labels[tab.page]}</Text></Pressable>; })}</View></View>;
}
export default function Index() { return <SafeAreaProvider><ThemeProvider><SafeAreaView style={{ flex: 1 }}><SessionProvider><Home /></SessionProvider></SafeAreaView></ThemeProvider></SafeAreaProvider>; }
