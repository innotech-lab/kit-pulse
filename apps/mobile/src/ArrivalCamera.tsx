// Pointage d'arrivée : caméra plein écran, 3 photos guidées prises automatiquement (compte à rebours),
// vérification du visage, résultat (Refaire / Envoyer), envoi puis confirmation.
import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, StatusBar, Text, View } from 'react-native';
import { CameraView } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse } from 'react-native-svg';
import Animated, { Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { FaceCheckResult as FaceCheckSchema, type FaceCheckResult } from '@kit-pulse/contracts';
import { api } from './api';
import { FeedbackIcon, Spinner } from './feedback';
import { Icon } from './icons';
import { Button, useTheme } from './ui';
import { time } from './time';

const STEPS = [
  { title: 'Regardez la caméra', hint: 'Placez votre visage dans l’ovale' },
  { title: 'Tournez légèrement la tête', hint: 'Vers la gauche ou vers la droite' },
  { title: 'Revenez de face', hint: 'Dernière photo' },
];
const COUNT = 3; // secondes avant la prise automatique
const VERDICT: Record<FaceCheckResult['verdict'], string> = { MATCH: 'Visage reconnu', NO_MATCH: 'Visage non reconnu', NO_FACE: 'Aucun visage détecté', LIVENESS_FAIL: 'La tête n’a pas assez bougé', NO_TEMPLATE: 'Visage pas encore enregistré', UNAVAILABLE: 'Vérification indisponible' };
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
type Phase = 'shoot' | 'check' | 'result' | 'done';

export function ArrivalCamera({ visible, onClose, onSend, sendError = '' }: { visible: boolean; onClose: () => void; onSend: (photo: string, frames: string[]) => Promise<false | (() => void)>; sendError?: string }) {
  const c = useTheme(), insets = useSafeAreaInsets(), camera = useRef<CameraView>(null);
  const [phase, setPhase] = useState<Phase>('shoot'), [images, setImages] = useState<string[]>([]), [result, setResult] = useState<FaceCheckResult | null>(null);
  const [count, setCount] = useState(COUNT), [shooting, setShooting] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState(''), [doneAt, setDoneAt] = useState('');
  const ring = useSharedValue(0), flash = useSharedValue(0), pulse = useSharedValue(1);

  function reset() { setPhase('shoot'); setImages([]); setResult(null); setError(''); setCount(COUNT); }
  useEffect(() => { if (visible) { reset(); setReady(false); } }, [visible]);
  useEffect(() => { pulse.value = withRepeat(withSequence(withTiming(1.03, { duration: 900 }), withTiming(1, { duration: 900 })), -1, false); }, [pulse]);

  // Compte à rebours de chaque étape, puis prise automatique.
  useEffect(() => {
    if (!visible || phase !== 'shoot' || !ready || shooting || images.length >= 3) return;
    setCount(COUNT); ring.value = 0;
    ring.value = withTiming(1, { duration: COUNT * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
    const ticks = [1, 2].map((s) => setTimeout(() => setCount(COUNT - s), s * 1000));
    const shot = setTimeout(() => void capture(), COUNT * 1000);
    return () => { ticks.forEach(clearTimeout); clearTimeout(shot); };
  }, [visible, phase, ready, images.length, shooting]);

  async function capture() {
    if (shooting || !camera.current) return;
    setShooting(true); setError('');
    flash.value = withSequence(withTiming(1, { duration: 60 }), withTiming(0, { duration: 260 }));
    const tmp: string[] = [];
    try {
      const shot = await camera.current.takePictureAsync({ quality: 0.75, shutterSound: false });
      if (!shot?.uri) throw new Error('La photo n’a pas pu être prise.');
      tmp.push(shot.uri);
      const r = await ImageManipulator.manipulateAsync(shot.uri, [{ resize: { width: images.length ? 320 : 480 } }], { compress: 0.65, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      tmp.push(r.uri);
      if (!r.base64) throw new Error('La photo n’a pas pu être préparée.');
      const next = [...images, `data:image/jpeg;base64,${r.base64}`];
      setImages(next);
      if (next.length === 3) {
        setPhase('check');
        try { setResult(FaceCheckSchema.parse(await api<FaceCheckResult>('POST', '/presence/face-check', { photo: next[0], livenessFrames: next.slice(1) }))); }
        catch { setResult({ verdict: 'UNAVAILABLE', score: null }); }
        setPhase('result');
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Capture impossible'); }
    finally { await Promise.allSettled(tmp.map((u) => FileSystem.deleteAsync(u, { idempotent: true }))); setShooting(false); }
  }

  async function send() {
    const after = await onSend(images[0]!, images.slice(1));
    if (!after) return false;
    // Confirmation plein écran, puis retour à l'écran de pointage.
    return () => { setDoneAt(time(new Date().toISOString())); setPhase('done'); setTimeout(() => { after(); }, 1600); };
  }

  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: 226 * (1 - ring.value) }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));
  const ovalStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const step = STEPS[Math.min(images.length, 2)]!;
  const ok = result?.verdict === 'MATCH';

  return <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <StatusBar barStyle="light-content" />
    <View style={{ flex: 1, backgroundColor: '#0d0b14' }}>
      {/* Caméra (ou photo figée pendant la vérification et le résultat) */}
      {phase === 'shoot' ? <CameraView ref={camera} facing="front" style={{ flex: 1 }} onCameraReady={() => setReady(true)} />
        : images[0] ? <Image source={{ uri: images[0] }} style={{ flex: 1 }} resizeMode="cover" blurRadius={phase === 'done' ? 18 : 0} /> : <View style={{ flex: 1 }} />}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#fff' }, flashStyle]} />

      {/* Voile sombre avec ovale de cadrage */}
      {phase !== 'done' && <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }, ovalStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 160" preserveAspectRatio="xMidYMid slice">
          <Ellipse cx="50" cy="70" rx="30" ry="40" stroke={phase === 'result' ? (ok ? '#5fcf93' : '#f0b25a') : '#ffffff'} strokeWidth="0.8" strokeDasharray={phase === 'shoot' ? '3 2' : undefined} fill="none" />
        </Svg>
      </Animated.View>}

      {/* En-tête : fermer + étapes */}
      <View style={{ position: 'absolute', top: insets.top + 10, left: 16, right: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={onClose} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={20} color="#fff" /></Pressable>
          <Text style={{ flex: 1, textAlign: 'center', color: '#fff', fontWeight: '700', fontSize: 16, marginRight: 44 }}>Pointer mon arrivée</Text>
        </View>
        {phase === 'shoot' && <View style={{ flexDirection: 'row', gap: 6 }}>{STEPS.map((_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < images.length ? c.accent : i === images.length ? '#fff' : 'rgba(255,255,255,0.3)' }} />)}</View>}
      </View>

      {/* Bas : consigne + déclencheur, vérification, résultat ou confirmation */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, paddingTop: 22, gap: 16, alignItems: 'center', backgroundColor: phase === 'shoot' ? 'rgba(13,11,20,0.55)' : 'transparent' }}>
        {phase === 'shoot' && <>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700' }}>PHOTO {Math.min(images.length + 1, 3)} / 3</Text>
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>{step.title}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.75)', fontSize: 14 }}>{step.hint}</Text>
          </View>
          {error ? <Text style={{ color: '#ffb4ab', textAlign: 'center' }}>{error}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Prendre la photo maintenant" disabled={shooting || !ready} onPress={() => void capture()} style={{ width: 84, height: 84, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={84} height={84} style={{ position: 'absolute' }}><Circle cx="42" cy="42" r="36" stroke="rgba(255,255,255,0.25)" strokeWidth="5" fill="none" /><AnimatedCircle cx="42" cy="42" r="36" stroke={c.accent} strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray="226" animatedProps={ringProps} transform="rotate(-90 42 42)" /></Svg>
            <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
              {shooting || !ready ? <Spinner color={c.accent} /> : <Text style={{ color: c.accent, fontSize: 24, fontWeight: '800' }}>{count}</Text>}
            </View>
          </Pressable>
          <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>Photo automatique · touchez pour la prendre maintenant</Text>
        </>}

        {phase === 'check' && <View style={{ backgroundColor: '#fff', borderRadius: 26, padding: 22, width: '100%', alignItems: 'center', gap: 12 }}>
          <Spinner color={c.accent} size={34} />
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>Vérification du visage…</Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>Quelques secondes</Text>
        </View>}

        {phase === 'result' && result && <View style={{ backgroundColor: '#fff', borderRadius: 26, padding: 20, width: '100%', gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: ok ? c.okSoft : c.warnSoft, alignItems: 'center', justifyContent: 'center' }}>{ok ? <FeedbackIcon kind="confirm" color={c.ok} size={24} quick /> : <Icon name="alert-circle" size={22} color={c.warn} />}</View>
            <View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>{VERDICT[result.verdict]}</Text><Text style={{ color: c.muted, fontSize: 13 }}>{result.score !== null ? `Ressemblance ${Math.round(result.score * 100)} % · ` : ''}les RH vérifient chaque arrivée</Text></View>
          </View>
          {sendError ? <Text style={{ color: c.danger, fontWeight: '600' }}>{sendError}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 6 }}>{images.map((p, i) => <Image key={i} source={{ uri: p }} style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: 12 }} />)}</View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button title="Refaire" secondary onPress={reset} /></View>
            <View style={{ flex: 1.4 }}><Button title={ok ? 'Envoyer mon arrivée' : 'Envoyer quand même'} feedback="send" onPress={send} /></View>
          </View>
        </View>}
      </View>

      {/* Confirmation */}
      {phase === 'done' && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: 'rgba(13,11,20,0.55)' }}>
        <View style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><FeedbackIcon kind="confirm" color="#fff" size={56} quick /></View>
        <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800' }}>Arrivée enregistrée</Text>
        <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 15 }}>à {doneAt} · à valider par les RH</Text>
      </View>}
    </View>
  </Modal>;
}
