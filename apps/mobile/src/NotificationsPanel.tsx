// Panneau des notifications : s'ouvre sous la cloche, par-dessus l'écran, sans le remplir.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { Notification, NotificationList } from '@kit-pulse/contracts';
import { api } from './api';
import { Icon } from './icons';
import { FEEDBACK_MS, FeedbackIcon } from './feedback';
import { Loading, Touch, useTheme } from './ui';

const when = (iso: string) => {
  const d = new Date(iso), now = new Date(), min = Math.round((now.getTime() - d.getTime()) / 60000);
  if (min < 1) return 'À l’instant';
  if (min < 60) return `Il y a ${min} min`;
  if (d.toDateString() === now.toDateString()) return `Aujourd’hui · ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
  return d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
};

export function NotificationsPanel({ visible, onClose, onNavigate, onUnread }: { visible: boolean; onClose: () => void; onNavigate: (link: string) => void; onUnread: (n: number) => void }) {
  const c = useTheme(), insets = useSafeAreaInsets();
  const [list, setList] = useState<NotificationList | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const p = useSharedValue(0);
  const load = useCallback(async () => { try { const value = await api<NotificationList>('GET', '/notifications'); setList(value); onUnread(value.unread); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }, [onUnread]);
  useEffect(() => { if (visible) { void load(); p.value = 0; p.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }); } }, [visible, load, p]);
  const panel = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * -10 }, { scale: 0.96 + p.value * 0.04 }] }));
  async function open(n: Notification) {
    setBusy(true);
    try { if (!n.readAt) await api('POST', `/notifications/${n.id}/read`); await load(); if (n.link) { onClose(); onNavigate(n.link); } }
    catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { setBusy(false); }
  }
  const [trashed, setTrashed] = useState(false);
  async function clearRead() { setBusy(true); try { await api('DELETE', '/notifications/read'); setTrashed(true); await new Promise((r) => setTimeout(r, FEEDBACK_MS)); setTrashed(false); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { setBusy(false); } }
  const readCount = list?.items.filter((n) => n.readAt).length ?? 0;
  async function readAll() { setBusy(true); try { await api('POST', '/notifications/read-all'); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { setBusy(false); } }
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <Pressable accessibilityLabel="Fermer les notifications" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(16,14,30,0.18)' }}>
      <Animated.View style={[{ position: 'absolute', top: insets.top + 62, right: 14, width: '88%', maxWidth: 380, maxHeight: '62%' }, panel]}>
        <View style={{ position: 'absolute', top: -7, right: 22, width: 16, height: 16, backgroundColor: c.surface, transform: [{ rotate: '45deg' }], borderRadius: 3 }} />
        <Pressable onPress={() => {}} style={{ backgroundColor: c.surface, borderRadius: 24, overflow: 'hidden', shadowColor: '#16162a', shadowOpacity: 0.18, shadowRadius: 30, shadowOffset: { width: 0, height: 14 }, elevation: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 16, paddingBottom: 10, gap: 8 }}>
            <Text style={{ flex: 1, color: c.text, fontSize: 17, fontWeight: '700' }}>Notifications</Text>
            {!!list?.unread && <View style={{ backgroundColor: c.accentSoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ color: c.accentInk, fontSize: 12, fontWeight: '700' }}>{list.unread} non lue{list.unread > 1 ? 's' : ''}</Text></View>}
            <Touch label="Tout marquer comme lu" disabled={busy || !list?.unread} onPress={() => void readAll()} style={{ paddingHorizontal: 8, paddingVertical: 6 }}><Text style={{ color: c.accent, fontSize: 13, fontWeight: '700' }}>Tout lire</Text></Touch>
            <Touch label="Effacer les notifications lues" disabled={busy || !readCount} onPress={() => void clearRead()} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sunken }}>{trashed ? <FeedbackIcon kind="delete" color={c.danger} size={20} /> : <Icon name="trash" size={17} color={c.text2} />}</Touch>
          </View>
          {error ? <Text style={{ color: c.danger, paddingHorizontal: 18, paddingBottom: 10 }}>{error}</Text> : null}
          {!list ? <View style={{ padding: 16 }}><Loading rows={2} /></View> : !list.items.length ?
            <View style={{ alignItems: 'center', paddingVertical: 30, gap: 8 }}><View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}><Icon name="bell" size={22} color={c.text2} /></View><Text style={{ color: c.text, fontWeight: '700' }}>Rien de nouveau</Text><Text style={{ color: c.muted, fontSize: 13 }}>Vos notifications apparaîtront ici</Text></View> :
            <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 8 }}>
              {list.items.map((n) => <Touch key={n.id} label={n.title} disabled={busy} onPress={() => void open(n)} style={{ flexDirection: 'row', gap: 12, padding: 10, borderRadius: 16, backgroundColor: n.readAt ? 'transparent' : c.bg, marginBottom: 2 }}>
                <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}><Icon name="bell" size={16} color={n.readAt ? c.muted : c.text} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: c.text, fontSize: 14, fontWeight: n.readAt ? '500' : '700' }} numberOfLines={2}>{n.title}</Text>
                  {n.body ? <Text style={{ color: c.text2, fontSize: 13 }} numberOfLines={2}>{n.body}</Text> : null}
                  <Text style={{ color: c.muted, fontSize: 11, marginTop: 2 }}>{when(n.createdAt)}</Text>
                </View>
                {!n.readAt && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent, marginTop: 6 }} />}
              </Touch>)}
            </ScrollView>}
        </Pressable>
      </Animated.View>
    </Pressable>
  </Modal>;
}

/** Carte qui glisse depuis le haut quand une notification arrive (comme la carte du web). */
export function NotificationPeek({ item, onOpen, onClose }: { item: Notification | null; onOpen: (n: Notification) => void; onClose: () => void }) {
  const c = useTheme(), insets = useSafeAreaInsets(), y = useSharedValue(-160), [shown, setShown] = useState<Notification | null>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (item) { setShown(item); y.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }); const t = setTimeout(() => close.current(), 6000); return () => clearTimeout(t); }
    y.value = withTiming(-160, { duration: 220, easing: Easing.in(Easing.cubic), reduceMotion: ReduceMotion.System });
    const t = setTimeout(() => setShown(null), 240); return () => clearTimeout(t);
  }, [item, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (!shown) return null;
  return <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 12, right: 12, top: insets.top + 6, alignItems: 'center', zIndex: 50 }, style]}>
    <Touch label={shown.title} onPress={() => onOpen(shown)} style={{ width: '100%', maxWidth: 480, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 22, backgroundColor: c.surface, shadowColor: '#16162a', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 14 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Icon name="bell" size={18} color="#fff" /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.muted, fontSize: 11, fontWeight: '700' }}>Nouvelle notification</Text>
        <Text style={{ color: c.text, fontSize: 14, fontWeight: '700' }} numberOfLines={1}>{shown.title}</Text>
        {shown.body ? <Text style={{ color: c.text2, fontSize: 13 }} numberOfLines={1}>{shown.body}</Text> : null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Fermer" hitSlop={10} onPress={onClose} style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sunken }}><Icon name="x" size={15} color={c.text2} /></Pressable>
    </Touch>
  </Animated.View>;
}
