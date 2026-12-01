// Notifications push du téléphone (bannière même app fermée).
// Fonctionne dans une version installée de l'app (build EAS avec un projectId). Dans Expo Go, l'enregistrement
// échoue sans bruit : l'app garde alors la carte « nouveauté » et la cloche.
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { api } from './api';

let current: string | null = null;
const handled = new Set<string>(); // notifications déjà ouvertes (pas deux fois la même)

// App ouverte : pas de bannière système, la carte de l'app prend le relais (pas de doublon).
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
});

/** Demande l'autorisation, récupère le jeton Expo du téléphone et l'envoie au serveur. */
export async function registerPush(): Promise<void> {
  try {
    if (Platform.OS === 'web') return;
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'KIT-Pulse', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 120, 80, 120], lightColor: '#5a3fd1' });
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return;
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api('POST', '/notifications/push-token', { token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    current = token;
  } catch { /* Expo Go ou push indisponible */ }
}

/** À la déconnexion : ce téléphone ne reçoit plus les notifications de ce compte. */
export async function unregisterPush(): Promise<void> {
  if (!current) return;
  try { await api('DELETE', '/notifications/push-token', { token: current }); } catch { /* ignoré */ }
  current = null;
}

/** Toucher une bannière ouvre la page concernée. */
export function onPushOpened(open: (link: string) => void): () => void {
  const linkOf = (r: Notifications.NotificationResponse) => (r.notification.request.content.data as { link?: string | null } | undefined)?.link;
  // App fermée : le toucher a eu lieu avant que l'app écoute, on le récupère une fois au démarrage.
  Notifications.getLastNotificationResponseAsync().then((r) => {
    if (!r || handled.has(r.notification.request.identifier)) return;
    handled.add(r.notification.request.identifier); const link = linkOf(r); if (link) open(link);
  }).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener((r) => { handled.add(r.notification.request.identifier); const link = linkOf(r); if (link) open(link); });
  return () => sub.remove();
}
