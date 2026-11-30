import { useCallback, useEffect, useState } from 'react';
import { AppState, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { NotificationList, User } from '@kit-pulse/contracts';
import { api } from '../src/api';
import { ChangePassword, SessionLoading, SessionProvider, SignIn, useSession } from '../src/Auth';
import { Activity, Agenda, Dashboard, Notifications, PresenceHistory, Tasks } from '../src/Lists';
import { Leaves } from '../src/Leaves';
import { Punch } from '../src/Punch';
import { Arrivals, Devices, Justifications } from '../src/Reviews';
import { ThemeProvider, useTheme } from '../src/ui';

type Page = 'pointage' | 'dashboard' | 'tasks' | 'agenda' | 'conges' | 'activity' | 'notifications' | 'arrivees' | 'reviews' | 'attendance' | 'presences' | 'devices';
const labels: Record<Page, string> = { pointage: 'Pointage', dashboard: 'Tableau de bord', tasks: 'Tâches', agenda: 'Agenda', conges: 'Congés', activity: 'Récap', notifications: 'Notifications', arrivees: 'Arrivées', reviews: 'Justifications', attendance: 'Présences', presences: 'Présences équipe', devices: 'Appareils' };
function pagesFor(user: User): Page[] {
  const mine: Page[] = user.role === 'ADMIN' ? [] : ['pointage', 'tasks', 'attendance'];
  const manager: Page[] = user.role === 'ADMIN' || user.role === 'HR' ? ['arrivees', 'reviews', 'presences'] : [];
  return [...(user.role === 'ADMIN' ? ['dashboard' as Page] : mine), ...(user.role !== 'MEMBER' && user.role !== 'ADMIN' ? ['dashboard' as Page] : []), 'agenda', 'conges', 'activity', 'notifications', ...(user.role === 'MEMBER' ? ['reviews' as Page] : []), ...manager, ...(user.role === 'ADMIN' ? ['devices' as Page] : [])];
}
function Home() {
  const { user, ready, logout } = useSession();
  const c = useTheme(), [page, setPage] = useState<Page | null>(null), [unread, setUnread] = useState(0), [logoutError, setLogoutError] = useState('');
  const refreshUnread = useCallback(() => { if (user && !user.mustChangePassword) void api<NotificationList>('GET', '/notifications').then((n) => setUnread(n.unread)).catch(() => {}); }, [user]);
  useEffect(() => { refreshUnread(); const interval = setInterval(() => { if (AppState.currentState === 'active') refreshUnread(); }, 45_000); const sub = AppState.addEventListener('change', (state) => { if (state === 'active') refreshUnread(); }); return () => { clearInterval(interval); sub.remove(); }; }, [refreshUnread]);
  if (!ready) return <SessionLoading />;
  if (!user) return <SignIn />;
  if (user.mustChangePassword) return <ChangePassword />;
  const pages = pagesFor(user), current = page && pages.includes(page) ? page : pages[0]!;
  function navigate(link: string) {
    const destination = link.replace(/^#/, '').split('/')[0] ?? '';
    if (destination === 'admin') { if (user?.role === 'ADMIN' && link.startsWith('#admin/devices')) setPage('devices'); else setLogoutError('Cette page d’administration n’est pas encore disponible sur mobile.'); return; }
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
    case 'attendance': content = <PresenceHistory />; break;
    case 'presences': content = <PresenceHistory team />; break;
    case 'devices': content = <Devices />; break;
  }
  return <View style={{ flex: 1, backgroundColor: c.bg }}><View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, backgroundColor: c.surface, borderBottomWidth: 1, borderColor: c.line }}><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><Text style={{ color: c.text, fontWeight: '600', flex: 1 }}>KIT-Pulse · {user.fullName}</Text><Text accessibilityRole="button" onPress={() => void logout().then(() => setPage(null)).catch((e: Error) => setLogoutError(e.message))} style={{ color: c.muted, padding: 12 }}>Déconnexion</Text></View>{logoutError ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{logoutError}</Text> : null}<ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"><View style={{ flexDirection: 'row', gap: 8 }}>{pages.map((name) => <Text key={name} accessibilityRole="button" accessibilityState={{ selected: current === name }} onPress={() => { setPage(name); setLogoutError(''); }} style={{ color: current === name ? c.onAccent : c.text, backgroundColor: current === name ? c.accent : c.surface, borderRadius: 10, overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 14, minHeight: 48 }}>{labels[name]}{name === 'notifications' && unread ? ` · ${unread}` : ''}</Text>)}</View></ScrollView></View><View style={{ flex: 1 }} key={current}>{content}</View></View>;
}
export default function Index() { return <SafeAreaProvider><ThemeProvider><SafeAreaView style={{ flex: 1 }}><SessionProvider><Home /></SessionProvider></SafeAreaView></ThemeProvider></SafeAreaProvider>; }
