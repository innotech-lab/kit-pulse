import { useEffect, useRef, useState } from 'react';
import { Alert, Image, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, { Easing, FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import { FaceCheckResult as FaceCheckSchema, WebPunchInput, type AttendanceDay, type FaceCheckResult, type Punch as PunchRecord, type PunchType, type User } from '@kit-pulse/contracts';
import { api } from './api';
import { proveDevice } from './device';
import { Button, Card, ErrorText, Label, Loading, Title, useTheme } from './ui';
import { day, isoDay, shiftDate, time } from './time';

type Today = { workDate: string; punches: PunchRecord[]; next: PunchType };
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

export function Punch({ user }: { user: User }) {
  const c = useTheme();
  const [today, setToday] = useState<Today | null>(null), [week, setWeek] = useState<AttendanceDay[]>([]);
  const [clock, setClock] = useState(() => new Date()), [refreshing, setRefreshing] = useState(false);
  const [schedule, setSchedule] = useState<{ weekday: number; startTime: string; endTime: string }[]>([]);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [capturing, setCapturing] = useState(false), [images, setImages] = useState<string[]>([]), [result, setResult] = useState<FaceCheckResult | null>(null);
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  async function refresh() {
    try {
      const now = new Date(), wd = now.getDay() || 7, from = isoDay(shiftDate(now, 1 - wd)), to = isoDay(shiftDate(now, 5 - wd));
      const [t, days, hours] = await Promise.all([api<Today>('GET', '/presence/me/today'), api<AttendanceDay[]>('GET', `/attendance/me?from=${from}&to=${to}`), api<{ weekday: number; startTime: string; endTime: string }[]>('GET', '/attendance/schedule')]);
      setToday(t); setWeek(days); setSchedule(hours); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
  }
  useEffect(() => { void refresh(); }, []);
  useEffect(() => { const timer = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(timer); }, []);
  const valid = today?.punches.filter((p) => p.reviewStatus !== 'REJECTED') ?? [];
  const hasArrival = valid.some((p) => p.type === 'IN');
  const isReturn = today?.next === 'IN' && hasArrival;
  async function send(type: PunchType, photo: string | null = null, frames: string[] = []) {
    setBusy(true); setError(''); setMessage('');
    try {
      const { nonce } = await api<{ nonce: string }>('POST', '/presence/challenge', { type });
      const proof = await proveDevice(nonce, user.fullName).catch(() => ({ deviceKeyId: null, deviceSignature: null, fingerprint: null, privateMode: null }));
      const location = await locate();
      const input = WebPunchInput.parse({ type, nonce, ...proof, ...location, photo, livenessFrames: frames });
      const value = await api<PunchRecord>('POST', '/presence/web-punch', input);
      setCapturing(false); setImages([]); setResult(null); setMessage(`${type === 'OUT' ? 'Départ' : isReturn ? 'Retour' : 'Arrivée'} enregistré à ${time(value.at)}${value.reviewStatus === 'PENDING' ? ' · à valider par les RH' : ''}`);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Pointage impossible'); } finally { setBusy(false); }
  }
  async function begin() {
    if (!today) return;
    if (today.next === 'OUT') { Alert.alert('Pointer votre départ maintenant ?', 'Votre journée sera marquée comme terminée à cette heure.', [{ text: 'Annuler', style: 'cancel' }, { text: 'Pointer mon départ', onPress: () => void send('OUT') }]); return; }
    if (isReturn) { await send('IN'); return; }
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
  const hours = schedule.find((s) => s.weekday === (clock.getDay() || 7));
  const todayKey = isoDay(clock);
  return <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 32, width: '100%', maxWidth: 480, alignSelf: 'center' }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void refresh().finally(() => setRefreshing(false)); }} />}>
    <Text style={{ color: c.muted, fontSize: 14 }}>{clock.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
    <Text style={{ color: c.text, fontSize: 48, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{clock.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hour12: false })}</Text>
    <ErrorText text={error} />{message ? <Animated.View entering={FadeInDown.duration(200).easing(Easing.out(Easing.quad)).reduceMotion(ReduceMotion.System).withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Feather name="check-circle" size={20} color={c.accent} /><Label>{message}</Label></Animated.View> : null}
    {!today ? <Loading /> : <View style={{ gap: 16 }}><Label muted>{!hasArrival ? 'Pas encore pointé' : today.next === 'OUT' ? `Arrivé à ${time(valid.find((p) => p.type === 'IN')!.at)}` : `Dernier pointage à ${time(valid[valid.length - 1]!.at)}`}{hours ? ` · horaire ${hours.startTime}–${hours.endTime}` : ''}</Label><Button height={56} disabled={busy || capturing} title={today.next === 'OUT' ? 'Pointer mon départ' : isReturn ? 'Pointer mon retour' : 'Pointer mon arrivée'} onPress={() => void begin()} /></View>}
    {capturing && <Card><Title>Photo d’arrivée</Title>{images.length < 3 ? <><Label>{instruction[images.length]}</Label><CameraView ref={camera} facing="front" style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 12, overflow: 'hidden' }} /><Button disabled={busy} title={busy ? 'Préparation…' : `Prendre la photo ${images.length + 1} sur 3`} onPress={() => void capture()} /></> : <><Image source={{ uri: images[0] }} style={{ height: 220, borderRadius: 12 }} resizeMode="cover" /><Label>{result ? faceLabel[result.verdict] : 'Analyse en cours…'}{result?.score !== null && result?.score !== undefined ? ` · ${Math.round(result.score * 100)} %` : ''}</Label><Label muted>Les RH vérifieront votre arrivée, même si la reconnaissance est indisponible.</Label><Button title="Envoyer mon arrivée" disabled={busy || !result} onPress={() => void send('IN', images[0]!, images.slice(1))} /><Button title="Reprendre les photos" secondary disabled={busy} onPress={() => { setImages([]); setResult(null); }} /></>}<Button title="Annuler" secondary disabled={busy} onPress={() => { setCapturing(false); setImages([]); setResult(null); }} /></Card>}
    <Card><Title>Cette semaine</Title>{week.length ? week.map((d, index) => { const isTodayWaiting = d.workDate === todayKey && !d.firstIn && d.status === 'ABSENT' && (!hours || clock.getHours() * 60 + clock.getMinutes() < Number(hours.endTime.slice(0, 2)) * 60 + Number(hours.endTime.slice(3))); const status = isTodayWaiting ? 'Pas encore pointé' : d.status === 'PRESENT' ? 'Présent' : d.status === 'LATE' ? 'En retard' : d.status === 'ABSENT' ? 'Absent' : d.status === 'LEAVE' ? 'En congé' : d.status === 'HOLIDAY' ? 'Férié' : d.status === 'OFF' ? 'Non travaillé' : 'À venir'; const times = d.firstIn ? `${time(d.firstIn)}${d.lastOut ? ` → ${time(d.lastOut)}` : ''}` : ''; return <Animated.View key={d.workDate} entering={FadeInDown.duration(200).delay(index * 30).easing(Easing.out(Easing.quad)).reduceMotion(ReduceMotion.System).withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 36, gap: 8 }}><Text style={{ color: c.text, flex: 1 }}>{day(d.workDate)}</Text><Text style={{ color: c.muted, fontVariant: ['tabular-nums'] }}>{times}</Text><Text style={{ color: c.muted, backgroundColor: c.bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12 }}>{status}</Text></Animated.View>; }) : <Label muted>Aucune journée pour cette semaine</Label>}</Card>
  </ScrollView>;
}
