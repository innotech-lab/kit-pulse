// Enregistrement du visage (administration) : plein écran, consentement, 4 photos guidées prises
// automatiquement (compte à rebours), vérification des photos, enregistrement puis confirmation.
import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, StatusBar, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse } from 'react-native-svg';
import Animated, { Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import type { FaceStatus, User } from '@kit-pulse/contracts';
import { api } from './api';
import { ask, FeedbackIcon, Spinner } from './feedback';
import { Icon } from './icons';
import { Button, useTheme } from './ui';

const SHOTS = [
  { title: 'De face', hint: 'Regardez droit vers la caméra' },
  { title: 'Un peu à gauche', hint: 'Tournez légèrement la tête vers la gauche' },
  { title: 'Un peu à droite', hint: 'Tournez légèrement la tête vers la droite' },
  { title: 'De face, sans lunettes', hint: 'Retirez vos lunettes si possible' },
];
const COUNT = 3;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
type Phase = 'consent' | 'shoot' | 'review' | 'done';

export function FaceEnroll({ person, status, onClose, onChanged }: { person: User; status: FaceStatus | null; onClose: () => void; onChanged: (s: FaceStatus, message: string) => void }) {
  const c = useTheme(), insets = useSafeAreaInsets(), camera = useRef<CameraView>(null), [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<Phase>('consent'), [consent, setConsent] = useState(false), [photos, setPhotos] = useState<string[]>([]);
  const [count, setCount] = useState(COUNT), [shooting, setShooting] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState(''), [doneText, setDoneText] = useState('');
  const ring = useSharedValue(0), flash = useSharedValue(0), pulse = useSharedValue(1);
  useEffect(() => { if (!permission?.granted) void requestPermission(); }, [permission?.granted, requestPermission]);
  useEffect(() => { pulse.value = withRepeat(withSequence(withTiming(1.03, { duration: 900 }), withTiming(1, { duration: 900 })), -1, false); }, [pulse]);

  // Compte à rebours de chaque photo, puis prise automatique.
  useEffect(() => {
    if (phase !== 'shoot' || !ready || shooting || photos.length >= SHOTS.length) return;
    setCount(COUNT); ring.value = 0;
    ring.value = withTiming(1, { duration: COUNT * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
    const ticks = [1, 2].map((s) => setTimeout(() => setCount(COUNT - s), s * 1000));
    const shot = setTimeout(() => void capture(), COUNT * 1000);
    return () => { ticks.forEach(clearTimeout); clearTimeout(shot); };
  }, [phase, ready, photos.length, shooting]);

  async function capture() {
    if (shooting || !camera.current) return;
    setShooting(true); setError('');
    flash.value = withSequence(withTiming(1, { duration: 60 }), withTiming(0, { duration: 260 }));
    const tmp: string[] = [];
    try {
      const shot = await camera.current.takePictureAsync({ quality: 0.8, shutterSound: false });
      if (!shot?.uri) throw new Error('La photo n’a pas pu être prise.');
      tmp.push(shot.uri);
      const r = await ImageManipulator.manipulateAsync(shot.uri, [{ resize: { width: 480 } }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      tmp.push(r.uri);
      if (!r.base64) throw new Error('La photo n’a pas pu être préparée.');
      const next = [...photos, `data:image/jpeg;base64,${r.base64}`];
      setPhotos(next);
      if (next.length === SHOTS.length) setPhase('review');
    } catch (e) { setError(e instanceof Error ? e.message : 'Capture impossible'); }
    finally { await Promise.allSettled(tmp.map((u) => FileSystem.deleteAsync(u, { idempotent: true }))); setShooting(false); }
  }
  async function save() {
    setError('');
    try { const s = await api<FaceStatus>('POST', `/users/${person.id}/face`, { photos, consent: true }); return () => { setDoneText('Visage enregistré'); setPhase('done'); setTimeout(() => { onChanged(s, 'Visage enregistré'); onClose(); }, 1500); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); return false; }
  }
  async function remove() {
    if (!(await ask('Supprimer l’empreinte ?', `L’empreinte faciale de ${person.fullName} sera supprimée.`, 'Supprimer', true))) return false;
    try { await api('DELETE', `/users/${person.id}/face`); return () => { onChanged({ enrolled: false, enrolledAt: null, enrolledBy: null, samples: 0 }, 'Empreinte supprimée'); onClose(); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Suppression impossible'); return false; }
  }

  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: 226 * (1 - ring.value) }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));
  const ovalStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const shot = SHOTS[Math.min(photos.length, SHOTS.length - 1)]!;
  const live = phase === 'consent' || phase === 'shoot';

  return <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <StatusBar barStyle="light-content" />
    <View style={{ flex: 1, backgroundColor: '#0d0b14' }}>
      {live && permission?.granted ? <CameraView ref={camera} facing="front" style={{ flex: 1 }} onCameraReady={() => setReady(true)} /> : photos[0] ? <Image source={{ uri: photos[0] }} style={{ flex: 1 }} resizeMode="cover" blurRadius={phase === 'done' ? 18 : 0} /> : <View style={{ flex: 1 }} />}
      {phase === 'consent' && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(13,11,20,0.6)' }} />}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#fff' }, flashStyle]} />
      {phase === 'shoot' && <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, ovalStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 160" preserveAspectRatio="xMidYMid slice"><Ellipse cx="50" cy="70" rx="30" ry="40" stroke="#fff" strokeWidth="0.8" strokeDasharray="3 2" fill="none" /></Svg>
      </Animated.View>}

      {/* En-tête */}
      <View style={{ position: 'absolute', top: insets.top + 10, left: 16, right: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={onClose} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={20} color="#fff" /></Pressable>
          <View style={{ flex: 1, alignItems: 'center', marginRight: 44 }}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Enregistrer le visage</Text><Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>{person.fullName}</Text></View>
        </View>
        {phase === 'shoot' && <View style={{ flexDirection: 'row', gap: 6 }}>{SHOTS.map((_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < photos.length ? c.accent : i === photos.length ? '#fff' : 'rgba(255,255,255,0.3)' }} />)}</View>}
      </View>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, paddingTop: 22, gap: 16, alignItems: 'center', backgroundColor: phase === 'shoot' ? 'rgba(13,11,20,0.55)' : 'transparent' }}>
        {/* 1. Consentement */}
        {phase === 'consent' && <View style={{ backgroundColor: '#fff', borderRadius: 26, padding: 20, width: '100%', gap: 14 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>Avant de commencer</Text>
          {status?.enrolled && <Text style={{ color: c.text2, fontSize: 13 }}>Un visage est déjà enregistré ({status.samples} photos). Le nouvel enregistrement le remplacera.</Text>}
          <Text style={{ color: c.muted, fontSize: 13 }}>4 photos seront prises automatiquement. Seule l’empreinte du visage est conservée, pas les photos.</Text>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent(!consent)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: consent ? c.accent : c.line, backgroundColor: consent ? c.accentSoft : c.surface }}>
            <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: consent ? c.accent : c.muted, backgroundColor: consent ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{consent && <Icon name="check-circle" size={14} color="#fff" />}</View>
            <Text style={{ flex: 1, color: c.text, fontSize: 14 }}>J’ai recueilli l’accord écrit de {person.fullName} pour enregistrer son visage.</Text>
          </Pressable>
          {!permission?.granted && <Text style={{ color: c.warn, fontSize: 13 }}>Autorisez la caméra pour continuer.</Text>}
          {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
          <Button title="Commencer les photos" icon="camera" disabled={!consent || !permission?.granted} onPress={() => { setPhotos([]); setPhase('shoot'); }} />
          {status?.enrolled && <Button title="Supprimer l’empreinte" secondary feedback="delete" onPress={remove} />}
        </View>}

        {/* 2. Photos automatiques */}
        {phase === 'shoot' && <>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700' }}>PHOTO {Math.min(photos.length + 1, SHOTS.length)} / {SHOTS.length}</Text>
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>{shot.title}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 14 }}>{shot.hint}</Text>
          </View>
          {error ? <Text style={{ color: '#ffb4ab', textAlign: 'center' }}>{error}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Prendre la photo maintenant" disabled={shooting || !ready} onPress={() => void capture()} style={{ width: 84, height: 84, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={84} height={84} style={{ position: 'absolute' }}><Circle cx="42" cy="42" r="36" stroke="rgba(255,255,255,0.25)" strokeWidth="5" fill="none" /><AnimatedCircle cx="42" cy="42" r="36" stroke={c.accent} strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray="226" animatedProps={ringProps} transform="rotate(-90 42 42)" /></Svg>
            <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>{shooting || !ready ? <Spinner color={c.accent} /> : <Text style={{ color: c.accent, fontSize: 24, fontWeight: '800' }}>{count}</Text>}</View>
          </Pressable>
          <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>Photo automatique · touchez pour la prendre maintenant</Text>
        </>}

        {/* 3. Vérification des photos */}
        {phase === 'review' && <View style={{ backgroundColor: '#fff', borderRadius: 26, padding: 20, width: '100%', gap: 14 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>Vérifiez les photos</Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>Le visage doit être net et bien visible sur chacune.</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>{photos.map((p, i) => <View key={i} style={{ flex: 1, gap: 4 }}><Image source={{ uri: p }} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 12 }} /><Text style={{ color: c.muted, fontSize: 10, textAlign: 'center' }} numberOfLines={1}>{SHOTS[i]!.title}</Text></View>)}</View>
          {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button title="Recommencer" secondary onPress={() => { setPhotos([]); setError(''); setReady(false); setPhase('shoot'); }} /></View>
            <View style={{ flex: 1.4 }}><Button title="Enregistrer le visage" feedback="confirm" onPress={save} /></View>
          </View>
        </View>}
      </View>

      {/* 4. Confirmation */}
      {phase === 'done' && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: 'rgba(13,11,20,0.55)' }}>
        <View style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><FeedbackIcon kind="confirm" color="#fff" size={56} quick /></View>
        <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800' }}>{doneText}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 15 }}>{person.fullName} peut pointer avec son visage</Text>
      </View>}
    </View>
  </Modal>;
}
