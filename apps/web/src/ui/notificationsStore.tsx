// Notifications partagees par la coquille : la cloche, la carte qui apparait a l'arrivee d'une nouveaute,
// les compteurs du menu et le nombre dans l'onglet du navigateur.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ArrivalReview, FaceRequest, Justification, Leave, Notification, NotificationList, User, WebDevice } from '@kit-pulse/contracts';
import { api } from '../core/api.ts';
import { useAutoRefresh } from './components.tsx';

/** Les notifications se verifient plus souvent que les pages (requete legere). */
const NOTIFY_REFRESH_MS = 20_000;
const SEEN_KEY = 'kp-notif-seen';

interface Store {
  data: NotificationList | null; error: string;
  refresh: () => Promise<void>;
  /** Nouveautes a montrer dans la carte (vide si rien de neuf). */
  fresh: Notification[]; dismissFresh: () => void;
  /** Compteur a afficher a cote d'une page du menu (travail en attente ou nouveautes non lues). */
  countFor: (path: string) => number;
}
const Ctx = createContext<Store | null>(null);
export const useNotifications = () => { const s = useContext(Ctx); if (!s) throw new Error('NotificationsProvider manquant'); return s; };

const readSeen = () => { try { return Number(sessionStorage.getItem(SEEN_KEY) ?? 0); } catch { return 0; } };
const writeSeen = (id: number) => { try { sessionStorage.setItem(SEEN_KEY, String(id)); } catch { /* navigation privee */ } };

export function NotificationsProvider({ user, children }: { user: User; children: ReactNode }) {
  const manager = user.role === 'ADMIN' || user.role === 'HR';
  const [data, setData] = useState<NotificationList | null>(null);
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState<Notification[]>([]);
  const [pending, setPending] = useState<Record<string, number>>({});
  // Plus grand identifiant deja montre dans une carte (garde pour la session de l'onglet).
  const seen = useRef(readSeen());

  const refresh = useCallback(async () => {
    try {
      const list = await api<NotificationList>('GET', '/notifications');
      setData(list); setError('');
      const news = list.items.filter((n) => !n.readAt && n.id > seen.current);
      if (news.length) {
        seen.current = Math.max(...news.map((n) => n.id)); writeSeen(seen.current);
        setFresh((old) => [...news, ...old.filter((o) => !news.some((n) => n.id === o.id))]);
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
    if (manager) {
      const [arrivals, leaves, justifs, devices, faces] = await Promise.all([
        api<ArrivalReview[]>('GET', '/presence/reviews').catch(() => null),
        api<Leave[]>('GET', '/leaves').catch(() => null),
        api<Justification[]>('GET', '/justifications').catch(() => null),
        user.role === 'ADMIN' ? api<WebDevice[]>('GET', '/devices/web').catch(() => null) : Promise.resolve(null),
        api<FaceRequest[]>('GET', '/users/face/requests').catch(() => null),
      ]);
      const devicesPending = devices?.filter((d) => d.status === 'PENDING').length ?? 0;
      setPending({
        arrivees: arrivals?.filter((a) => a.reviewStatus === 'PENDING' && a.userId !== user.id).length ?? 0,
        conges: leaves?.filter((l) => l.status === 'PENDING' && l.userId !== user.id).length ?? 0,
        visages: faces?.filter((f) => f.userId !== user.id).length ?? 0,
        reviews: justifs?.filter((j) => j.status === 'PENDING' && j.userId !== user.id).length ?? 0,
        ...(user.role === 'ADMIN' ? { 'admin/devices': devicesPending } : {}),
      });
    }
  }, [manager, user.id]);
  useEffect(() => { void refresh(); }, [refresh]);
  useAutoRefresh(refresh, NOTIFY_REFRESH_MS);

  // Onglet du navigateur : « (2) KIT-Pulse » tant qu'il reste des non lues.
  useEffect(() => {
    const n = data?.unread ?? 0;
    document.title = n ? `(${n > 99 ? '99+' : n}) KIT-Pulse` : 'KIT-Pulse';
  }, [data?.unread]);
  useEffect(() => () => { document.title = 'KIT-Pulse'; }, []);

  const countFor = useCallback((path: string) => {
    // Une page compte aussi ce qui attend dans ses onglets (« admin » = « admin/devices » + ...).
    const own = (p: string) => p in pending ? pending[p]! : data?.items.filter((n) => !n.readAt && n.link === `#${p}`).length ?? 0;
    const tabs = new Set([...Object.keys(pending), ...(data?.items.filter((n) => !n.readAt).map((n) => n.link?.slice(1) ?? '') ?? [])].filter((k) => k.startsWith(`${path}/`)));
    return own(path) + [...tabs].reduce((s, t) => s + own(t), 0);
  }, [pending, data]);

  return <Ctx.Provider value={{ data, error, refresh, fresh, dismissFresh: () => setFresh([]), countFor }}>{children}</Ctx.Provider>;
}

/** Ouvre une notification : la marque lue et va a son sujet. */
export async function openNotification(item: Notification, refresh: () => Promise<void>) {
  if (!item.readAt) await api('POST', `/notifications/${item.id}/read`);
  await refresh();
  if (item.link && /^#[a-z][a-z0-9-]*(\/[a-z][a-z0-9-]*)?$/i.test(item.link)) location.hash = item.link;
}
