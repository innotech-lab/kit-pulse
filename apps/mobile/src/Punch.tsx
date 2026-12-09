import { useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Icon as Feather, type IconName } from './icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import { siteLocalNow, siteParts, siteDay, serverNow, FaceCheckResult as FaceCheckSchema, WebPunchInput, type AttendanceDay, type MyFaceStatus, type FaceCheckResult, type Punch as PunchRecord, type PunchType, type User, lateness, lateLabel } from '@kit-pulse/contracts';
import { api, ApiError } from './api';
import { clearRefused, saveOfflinePunch, watchOffline, type PendingPunch, type RefusedPunch } from './offlineQueue';
import { proveDevice } from './device';
import { ArrivalCamera } from './ArrivalCamera';
import { Icon } from './icons';
import { useFestive } from './festive';
import { Avatar, Button, Card, Clock, ErrorText, IconButton, Label, ListItem, Loading, Notice, Pill, Stat, Title, useTheme } from './ui';
import { duration, isoDay, shiftDate, time } from './time';

type Today = { workDate: string; punches: PunchRecord[]; next: PunchType };
// Dernière journée connue, pour savoir quoi pointer (arrivée ou départ) même sans réseau.
const TODAY_CACHE = `${FileSystem.documentDirectory ?? ''}today-cache.json`;
const offlineError = (e: unknown) => e instanceof ApiError && e.status === 0;
const instruction = ['Regardez la caméra', 'Tournez légèrement la tête sur le côté', 'Revenez de face'];
const faceLabel: Record<FaceCheckResult['verdict'], string> = { MATCH: 'Visage reconnu', NO_MATCH: 'Visage non reconnu', NO_FACE: 'Aucun visage détecté', LIVENESS_FAIL: 'La tête n’a pas assez bougé', NO_TEMPLATE: 'Visage pas encore enregistré', UNAVAILABLE: 'Analyse indisponible pour le moment' };

async function locate(): Promise<{ geo: { lat: number; lng: number; accuracy: number } | null; geoError: 'DENIED' | 'UNAVAILABLE' | null }> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return { geo: null, geoError: 'DENIED' };
    const value = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 15_000))]);
    const { latitude: lat, longitude: lng, accuracy } = value.coords;
    if (accuracy === null) return { geo: null, geoError: 'UNAVAILABLE' };
    return { geo: { lat, lng, accuracy: Math.min(100_000, Math.max(0, accuracy)) }, geoError: null };
  } catch { return { geo: null, geoError: 'UNAVAILABLE' }; }
}

export function Punch({ user, onFace, onJustify }: { user: User; onFace?: () => void; onJustify?: (kind: 'LATE', date: string) => void }) {
  const c = useTheme(), insets = useSafeAreaInsets(), festive = !!useFestive();
  const [loadedToday, setToday] = useState<Today | null>(null), [week, setWeek] = useState<AttendanceDay[]>([]);
  const [clock, setClock] = useState(() => serverNow()), [refreshing, setRefreshing] = useState(false);
  const [schedule, setSchedule] = useState<{ weekday: number; startTime: string; endTime: string; graceMinutes?: number }[]>([]);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [capturing, setCapturing] = useState(false), [images, setImages] = useState<string[]>([]), [result, setResult] = useState<FaceCheckResult | null>(null);
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [face, setFace] = useState<MyFaceStatus | null>(null);
  const [pending, setPending] = useState<PendingPunch[]>([]), [refused, setRefused] = useState<RefusedPunch[]>([]), [offline, setOffline] = useState(false);
  useEffect(() => watchOffline((q) => { setPending(q.pending); setRefused(q.refused); }), []);
  useEffect(() => { api<MyFaceStatus>('GET', '/users/me/face').then(setFace).catch(() => {}); }, []);
  async function refresh() {
    try {
      const now = siteLocalNow(), wd = now.getDay() || 7, from = isoDay(shiftDate(now, 1 - wd)), to = isoDay(shiftDate(now, 5 - wd));
      const [t, days, hours] = await Promise.all([api<Today>('GET', '/presence/me/today'), api<AttendanceDay[]>('GET', `/attendance/me?from=${from}&to=${to}`), api<{ weekday: number; startTime: string; endTime: string }[]>('GET', '/attendance/schedule')]);
      setToday(t); setWeek(days); setSchedule(hours); setError(''); setOffline(false);
      void FileSystem.writeAsStringAsync(TODAY_CACHE, JSON.stringify({ today: t, schedule: hours })).catch(() => {});
    } catch (e) {
      if (!offlineError(e)) { setError(e instanceof Error ? e.message : 'Chargement impossible'); return; }
      // Pas de réseau : on reprend la dernière journée connue si c'est bien aujourd'hui.
      setOffline(true); setError('');
      try {
        const cached = JSON.parse(await FileSystem.readAsStringAsync(TODAY_CACHE)) as { today: Today; schedule: typeof schedule };
        if (cached.today.workDate === siteDay()) { setToday((cur) => cur ?? cached.today); setSchedule((cur) => cur.length ? cur : cached.schedule); }
      } catch { /* jamais chargé sur ce téléphone */ }
    }
  }
  useEffect(() => { void refresh(); }, []);
  useEffect(() => { const timer = setInterval(() => setClock(serverNow()), 1000); return () => clearInterval(timer); }, []);
  let today = loadedToday;
  // Les pointages hors ligne en attente d'envoi comptent déjà pour l'affichage (arrivée faite, prochain = départ…).
  const queued = pending.filter((p) => today && siteDay(p.gpsAt ?? p.deviceAt) === today.workDate)
    .map((p, i): PunchRecord => ({ id: -1 - i, userId: user.id, type: p.type, at: p.gpsAt ?? p.deviceAt, workDate: today!.workDate, networkId: null, source: 'AGENT', simulated: false, reviewStatus: 'PENDING', reviewNote: null }));
  if (today && queued.length) today = { ...today, punches: [...today.punches, ...queued], next: queued[queued.length - 1]!.type === 'IN' ? 'OUT' : 'IN' };
  const valid = today?.punches.filter((p) => p.reviewStatus !== 'REJECTED') ?? [];
  const hasArrival = valid.some((p) => p.type === 'IN');
  const isReturn = today?.next === 'IN' && hasArrival;
  async function send(type: PunchType, photo: string | null = null, frames: string[] = []) {
    setBusy(true); setError(''); setMessage('');
    const label = type === 'OUT' ? 'Départ' : isReturn ? 'Retour' : 'Arrivée';
    try {
      const { nonce } = await api<{ nonce: string }>('POST', '/presence/challenge', { type });
      const proof = await proveDevice(nonce, user.fullName).catch(() => ({ deviceKeyId: null, deviceSignature: null, fingerprint: null, privateMode: null }));
      const location = await locate();
      const input = WebPunchInput.parse({ type, nonce, ...proof, ...location, photo, livenessFrames: frames });
      const value = await api<PunchRecord>('POST', '/presence/web-punch', input);
      const done = () => { setCapturing(false); setImages([]); setResult(null); setMessage(`${type === 'OUT' ? 'Départ' : isReturn ? 'Retour' : 'Arrivée'} enregistré à ${time(value.at)}${value.reviewStatus === 'PENDING' ? ' · à valider par les RH' : ''}`); void refresh(); };
      return done;
    } catch (e) {
      if (!offlineError(e)) { setError(e instanceof Error ? e.message : 'Pointage impossible'); return false; }
      // Pas de réseau : le pointage est gardé sur le téléphone et partira tout seul au retour de la connexion.
      setOffline(true);
      const saved = await saveOfflinePunch(type, photo, frames);
      if (!saved.ok) { setError(saved.message); return false; }
      return () => { setCapturing(false); setImages([]); setResult(null); setMessage(`Pas de réseau : ${label.toLowerCase()} de ${time(saved.at)} gardé sur le téléphone. Il sera envoyé dès le retour de la connexion, puis validé par les RH.`); };
    } finally { setBusy(false); }
  }
  async function begin() {
    if (!today) return;
    if (today.next === 'OUT') { Alert.alert('Pointer votre départ maintenant ?', 'Votre journée sera marquée comme terminée à cette heure.', [{ text: 'Annuler', style: 'cancel' }, { text: 'Pointer mon départ', onPress: () => void send('OUT').then((done) => { if (done) done(); }) }]); return; }
    if (isReturn) { const done = await send('IN'); if (done) done(); return; }
    const grant = permission?.granted ? permission : await requestPermission();
    if (!grant.granted) { setError('Autorisez la caméra pour prendre votre photo d’arrivée.'); return; }
    setError(''); setImages([]); setResult(null); setCapturing(true);
  }
  async function capture() {
    setBusy(true); setError('');
    const temporaryFiles: string[] = [];
    try {
      const photo = await camera.current?.takePictureAsync({ quality: 0.75, shutterSound: false });
      if (!photo?.uri) throw new Error('La photo n’a pas pu être prise.');
      temporaryFiles.push(photo.uri);
      const resized = await ImageManipulator.manipulateAsync(photo.uri, [{ resize: { width: images.length ? 320 : 480 } }], { compress: 0.65, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      temporaryFiles.push(resized.uri);
      if (!resized.base64) throw new Error('La photo n’a pas pu être préparée.');
      const next = [...images, `data:image/jpeg;base64,${resized.base64}`];
      setImages(next);
      if (next.length === 3) {
        try { setResult(FaceCheckSchema.parse(await api<FaceCheckResult>('POST', '/presence/face-check', { photo: next[0], livenessFrames: next.slice(1) }))); }
        catch { setResult({ verdict: 'UNAVAILABLE', score: null }); }
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Capture impossible'); } finally { await Promise.allSettled(temporaryFiles.map((uri) => FileSystem.deleteAsync(uri, { idempotent: true }))); setBusy(false); }
  }
  const hours = schedule.find((s) => s.weekday === siteParts(clock).weekday);
  const todayKey = siteDay(clock);
  const todayDay = week.find((d) => d.workDate === siteDay(clock));
  const late = lateness({ now: clock, schedule, day: todayDay, firstIn: valid.find((p) => p.type === 'IN')?.at ?? null });
  const firstIn = valid.find((p) => p.type === 'IN'), lastOut = [...valid].reverse().find((p) => p.type === 'OUT');
  const workedToday = firstIn ? Math.max(0, Math.round(((today?.next === 'OUT' ? clock.getTime() : lastOut ? new Date(lastOut.at).getTime() : clock.getTime()) - new Date(firstIn.at).getTime()) / 60000)) : 0;
  const state = !today ? '' : !hasArrival ? 'Pas encore pointé' : today.next === 'OUT' ? 'Au bureau' : 'Sorti';
  const firstName = user.fullName.split(' ')[0];
  const minutesOf = (d: AttendanceDay) => d.firstIn ? Math.max(0, Math.round(((d.lastOut ? new Date(d.lastOut) : d.workDate === todayKey ? clock : new Date(d.firstIn)).getTime() - new Date(d.firstIn).getTime()) / 60000)) : 0;
  const target = hours ? Math.max(60, Number(hours.endTime.slice(0, 2)) * 60 + Number(hours.endTime.slice(3)) - Number(hours.startTime.slice(0, 2)) * 60 - Number(hours.startTime.slice(3))) : 540;
  const scale = Math.max(target, ...week.map(minutesOf));
  const weekTotal = week.reduce((n, d) => n + minutesOf(d), 0);
  return <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 130, gap: 18, width: '100%', maxWidth: 520, alignSelf: 'center' }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl tintColor={c.accent} colors={[c.accent]} refreshing={refreshing} onRefresh={() => { setRefreshing(true); void refresh().finally(() => setRefreshing(false)); }} />}>

    <ListItem index={1}><Card tone="accent" style={{ padding: 22, gap: 18, overflow: 'hidden' }}>
      {!festive && <>
        <View pointerEvents="none" style={{ position: 'absolute', right: -60, top: -70, width: 220, height: 220, borderRadius: 110, borderWidth: 28, borderColor: 'rgba(255,255,255,0.10)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', right: 30, bottom: -90, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(255,255,255,0.06)' }} />
      </>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: today?.next === 'OUT' ? c.cyan : 'rgba(255,255,255,0.7)' }} /><Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{state || 'Chargement'}</Text></View>
        <View style={{ flex: 1 }} />
        {hours && <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600' }}>Horaire {hours.startTime}–{hours.endTime}</Text>}
      </View>
      <Clock size={58} color="#ffffff" align="flex-start" />
      {!today ? <View style={{ height: 54, borderRadius: 27, backgroundColor: 'rgba(255,255,255,0.18)' }} /> :
        <Button light height={56} icon={today.next === 'OUT' ? 'log-out' : isReturn ? 'log-in' : 'camera'} disabled={busy || capturing} title={busy ? 'Envoi…' : today.next === 'OUT' ? 'Pointer mon départ' : isReturn ? 'Pointer mon retour' : 'Pointer mon arrivée'} onPress={() => void begin()} />}
      {!hasArrival && today && <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 12, textAlign: 'center', marginTop: -6 }}>Une photo est prise pour confirmer votre arrivée</Text>}
    </Card></ListItem>

    {face && !face.enrolled && face.request?.status !== 'PENDING' && onFace && <ListItem index={1}><Pressable accessibilityRole="button" onPress={onFace} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: 20, padding: 14, borderWidth: 1.5, borderColor: c.accentSoft }}>
      <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="camera" size={19} color={c.accent} /></View>
      <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '700' }}>{face.request?.status === 'REJECTED' ? 'Refaites l’enregistrement de votre visage' : 'Enregistrez votre visage'}</Text><Text style={{ color: c.muted, fontSize: 12 }}>Vos arrivées seront reconnues automatiquement</Text></View>
      <Icon name="chevron-right" size={20} color={c.muted} />
    </Pressable></ListItem>}
    {late && <ListItem index={1}><Pressable accessibilityRole={late.kind === 'arrived' && !late.justified && !late.justificationPending && onJustify ? 'button' : undefined} disabled={!(late.kind === 'arrived' && !late.justified && !late.justificationPending && onJustify)} onPress={() => onJustify?.('LATE', today?.workDate ?? siteDay(clock))} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: late.kind === 'arrived' && late.justified ? c.okSoft : c.warnSoft, borderRadius: 20, padding: 14 }}>
      <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Icon name="clock" size={19} color={late.kind === 'arrived' && late.justified ? c.ok : c.warn} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: late.kind === 'arrived' && late.justified ? c.ok : c.warn, fontWeight: '800', fontSize: 15 }}>{late.kind === 'running' ? `Vous êtes en retard de ${lateLabel(late.minutes)}` : `Arrivé avec ${lateLabel(late.minutes)} de retard`}</Text>
        <Text style={{ color: c.text2, fontSize: 12 }}>{late.kind === 'running' ? `À l’heure jusqu’à ${late.limit}. Pointez votre arrivée dès que vous êtes là.` : late.justified ? 'Retard justifié.' : late.justificationPending ? 'Justification envoyée, en attente des RH.' : `À l’heure jusqu’à ${late.limit}. Touchez ici pour justifier ce retard.`}</Text>
      </View>
      {late.kind === 'arrived' && !late.justified && !late.justificationPending && onJustify && <Icon name="chevron-right" size={20} color={c.muted} />}
    </Pressable></ListItem>}
    {(offline || pending.length > 0) && <ListItem index={1}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.warnSoft, borderRadius: 20, padding: 14 }}>
      <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Icon name="send" size={18} color={c.warn} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.warn, fontWeight: '800', fontSize: 15 }}>{pending.length ? `${pending.length} pointage${pending.length > 1 ? 's' : ''} en attente d’envoi` : 'Pas de réseau'}</Text>
        <Text style={{ color: c.text2, fontSize: 12 }}>{pending.length ? `${pending.map((p) => `${p.type === 'OUT' ? 'Départ' : 'Arrivée'} ${time(p.gpsAt ?? p.deviceAt)}`).join(' · ')}. Envoi automatique dès le retour de la connexion.` : 'Vous pouvez quand même pointer : le pointage sera gardé sur le téléphone puis envoyé.'}</Text>
      </View>
    </View></ListItem>}
    {refused.length > 0 && <ListItem index={1}><Pressable accessibilityRole="button" onPress={() => void clearRefused()} style={{ backgroundColor: c.dangerSoft, borderRadius: 20, padding: 14, gap: 4 }}>
      {refused.map((r, i) => <Text key={i} style={{ color: c.danger, fontSize: 13 }}><Text style={{ fontWeight: '800' }}>{r.type === 'OUT' ? 'Départ' : 'Arrivée'} hors ligne de {time(r.at)} refusé : </Text>{r.message}</Text>)}
      <Text style={{ color: c.muted, fontSize: 12 }}>Touchez pour masquer</Text>
    </Pressable></ListItem>}
    <ErrorText text={error} /><Notice text={message} />

    <ArrivalCamera visible={capturing} sendError={capturing ? error : ''} onClose={() => setCapturing(false)} onSend={(photo, frames) => send('IN', photo, frames)} />

    <ListItem index={2} style={{ flexDirection: 'row', gap: 10 }}>
      <Stat icon="log-in" label="Arrivée" value={firstIn ? time(firstIn.at) : '--:--'} />
      <Stat icon="log-out" label="Départ" value={lastOut && today?.next !== 'OUT' ? time(lastOut.at) : '--:--'} />
      <Stat icon="clock" label="Au bureau" value={firstIn ? duration(workedToday) : '0 min'} />
    </ListItem>

    <ListItem index={3}><Card style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Title>Cette semaine</Title><Text style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>Temps au bureau par jour</Text></View>
        <View style={{ alignItems: 'flex-end' }}><Text style={{ color: c.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{duration(weekTotal)}</Text><Text style={{ color: c.muted, fontSize: 11 }}>au total</Text></View>
      </View>
      {!week.length ? <Loading rows={1} /> : <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 150, gap: 10 }}>
        {week.map((d) => { const m = minutesOf(d), isToday = d.workDate === todayKey, future = d.workDate > todayKey; const tone = d.status === 'LATE' ? c.warn : d.status === 'ABSENT' && !isToday ? c.danger : d.status === 'LEAVE' || d.status === 'HOLIDAY' ? c.cyan : c.accent; const label = new Date(`${d.workDate}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''); return <View key={d.workDate} style={{ flex: 1, alignItems: 'center', gap: 8 }}>
          <Text style={{ color: isToday ? c.accent : c.muted, fontSize: 10, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{m ? duration(m).replace(' min', 'm').replace(' h ', 'h') : ''}</Text>
          <View style={{ width: '100%', maxWidth: 34, height: 100, borderRadius: 12, backgroundColor: future ? c.bg : c.sunken, justifyContent: 'flex-end', overflow: 'hidden' }}>
            <Bar ratio={m / scale} color={isToday ? c.accent : d.status === 'ABSENT' && !isToday ? c.line : '#c9c9d6'} />
          </View>
          <View style={{ width: 34, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: isToday ? c.accent : 'transparent' }}><Text style={{ color: isToday ? '#fff' : c.text2, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' }}>{label.slice(0, 3)}</Text></View>
        </View>; })}
      </View>}
      <View style={{ flexDirection: 'row', gap: 16 }}>{[[c.accent, 'Aujourd’hui'], ['#c9c9d6', 'Jours passés']].map(([color, text]) => <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} /><Text style={{ color: c.muted, fontSize: 11 }}>{text}</Text></View>)}</View>
    </Card></ListItem>
  </ScrollView>;
}

/** Barre verticale qui pousse depuis le bas. */
function Bar({ ratio, color }: { ratio: number; color: string }) {
  const h = useSharedValue(0);
  useEffect(() => { h.value = withTiming(Math.max(0, Math.min(1, ratio)), { duration: 700, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }); }, [ratio, h]);
  const style = useAnimatedStyle(() => ({ height: `${h.value * 100}%` }));
  return <Animated.View style={[{ width: '100%', borderRadius: 12, backgroundColor: color }, style]} />;
}
