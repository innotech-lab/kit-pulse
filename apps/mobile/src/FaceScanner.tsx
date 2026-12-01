// Scanner de visage plein écran. Détection réelle sur le téléphone (VisionCamera + Google ML Kit) :
// la photo se prend toute seule quand la bonne position est tenue un court instant. Consignes en direct
// (cadrage, distance, tête droite, pas de profil) et jauge de rotation. Sans détection (Expo Go) : compte à rebours.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CameraView } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse } from 'react-native-svg';
import Animated, { Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { Spinner } from './feedback';
import { useTheme } from './ui';

/** Cible d'une étape : de face, d'un côté, ou du côté opposé à l'étape précédente. */
export type Target = 'front' | 'side' | 'other-side';
export interface ScanStep { title: string; hint: string; target: Target }

// Détection native disponible seulement dans l'app compilée (pas dans Expo Go).
type Native = { VC: typeof import('react-native-vision-camera'); FD: typeof import('react-native-vision-camera-face-detector') };
let native: Native | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  native = { VC: require('react-native-vision-camera'), FD: require('react-native-vision-camera-face-detector') };
} catch { native = null; }
export const hasLiveDetection = () => native !== null;

// Seuils (degrés). Le visage doit être de face à moins de FRONT, tourné entre SIDE_MIN et SIDE_MAX pour un côté.
const FRONT = 9, SIDE_MIN = 16, SIDE_MAX = 36, PROFILE = 42, ROLL_MAX = 11, HOLD_MS = 700, COUNT = 3;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

async function toJpeg(uri: string, width: number) {
  const r = await ImageManipulator.manipulateAsync(uri, [{ resize: { width } }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true });
  await FileSystem.deleteAsync(r.uri, { idempotent: true }).catch(() => {});
  if (!r.base64) throw new Error('La photo n’a pas pu être préparée.');
  return `data:image/jpeg;base64,${r.base64}`;
}

const CAM_STYLE = { flex: 1, transform: [{ scaleX: -1 }] };

export function FaceScanner({ steps, onDone, firstWidth = 480, otherWidth = 320 }: { steps: ScanStep[]; onDone: (photos: string[]) => void; firstWidth?: number; otherWidth?: number }) {
  const c = useTheme(), insets = useSafeAreaInsets();
  const [photos, setPhotos] = useState<string[]>([]), [shooting, setShooting] = useState(false), [error, setError] = useState('');
  const [tip, setTip] = useState('Placez votre visage dans l’ovale'), [yaw, setYaw] = useState<number | null>(null), [ok, setOk] = useState(false), [count, setCount] = useState(COUNT);
  const [size, setSize] = useState({ w: 1, h: 1 }), firstSide = useRef<number>(0), holdSince = useRef<number | null>(null);
  const ring = useSharedValue(0), flash = useSharedValue(0), pulse = useSharedValue(1);
  const step = steps[Math.min(photos.length, steps.length - 1)]!;
  const doneRef = useRef(false), busyRef = useRef(false), photosRef = useRef<string[]>([]), pauseUntil = useRef(0);
  useEffect(() => { pulse.value = withRepeat(withSequence(withTiming(1.03, { duration: 900 }), withTiming(1, { duration: 900 })), -1, false); }, [pulse]);

  async function keep(uri: string) {
    // Toujours la liste à jour (référence) : sinon chaque photo remplace la précédente et le scan tourne en rafale.
    const photo = await toJpeg(uri, photosRef.current.length ? otherWidth : firstWidth);
    const next = [...photosRef.current, photo];
    photosRef.current = next; setPhotos(next); holdSince.current = null; ring.value = 0;
    pauseUntil.current = Date.now() + 1200; // courte pause avant l'étape suivante
    if (next.length >= steps.length && !doneRef.current) { doneRef.current = true; onDone(next); }
  }
  function flashNow() { flash.value = withSequence(withTiming(1, { duration: 60 }), withTiming(0, { duration: 260 })); }

  // ---------- Détection réelle ----------
  const VC = native?.VC, FD = native?.FD, NativeCamera = VC?.Camera as unknown as React.ComponentType<Record<string, unknown>>;
  const device = VC?.useCameraDevice('front');
  const permission = VC?.useCameraPermission();
  const photoOptions = useMemo(() => ({ quality: 0.85, targetResolution: { width: 1280, height: 960 }, qualityPrioritization: 'speed' as const }), []);
  const photoOutput = VC?.usePhotoOutput(photoOptions);
  useEffect(() => { if (permission && !permission.hasPermission) void permission.requestPermission(); }, [permission?.hasPermission]);
  async function captureNative() {
    if (busyRef.current || doneRef.current || !photoOutput) return;
    busyRef.current = true; setShooting(true); setError(''); flashNow();
    // La caméra peut être en train de se (re)brancher : on réessaie quelques fois avant d'abandonner.
    for (let i = 0; i < 4; i++) {
      try { const p = await photoOutput.capturePhoto({}, {}); const path = await p.saveToTemporaryFileAsync(); await keep(path.startsWith('file://') ? path : `file://${path}`); break; }
      catch (e) { console.warn('[FaceScanner] capture', i, e instanceof Error ? e.message : String(e)); if (i === 3) { setError('La photo n’a pas pu être prise, gardez la position un instant'); holdSince.current = null; } else await new Promise((r) => setTimeout(r, 350)); }
    }
    busyRef.current = false; setShooting(false);
  }
  function onFaces(faces: { bounds: { x: number; y: number; width: number; height: number }; yawAngle: number; rollAngle: number; pitchAngle: number }[]) {
    if (busyRef.current || doneRef.current || Date.now() < pauseUntil.current) return;
    const f = faces[0];
    const fail = (t: string) => { setTip(t); setOk(false); holdSince.current = null; ring.value = withTiming(0, { duration: 150 }); };
    if (!f) { setYaw(null); return fail('Placez votre visage dans l’ovale'); }
    if (faces.length > 1) return fail('Une seule personne devant la caméra');
    setYaw(f.yawAngle);
    // Pas de contrôle de cadrage : les coordonnées de la caméra ne sont pas celles de l'écran (taille et rotation varient).
    if (Math.abs(f.rollAngle) > ROLL_MAX) return fail('Gardez la tête droite, sans l’incliner');
    if (Math.abs(f.yawAngle) > PROFILE) return fail('Pas de profil : revenez un peu vers la caméra');
    const a = Math.abs(f.yawAngle), sign = Math.sign(f.yawAngle);
    const good = step.target === 'front' ? a < FRONT && Math.abs(f.pitchAngle) < 15
      : step.target === 'side' ? a >= SIDE_MIN && a <= SIDE_MAX
      : a >= SIDE_MIN && a <= SIDE_MAX && sign === -firstSide.current;
    if (!good) {
      if (step.target === 'front') return fail(a >= FRONT ? 'Regardez bien en face' : 'Levez ou baissez un peu le menton');
      if (step.target === 'other-side' && a >= SIDE_MIN && sign === firstSide.current) return fail('De l’autre côté, maintenant');
      return fail(a < SIDE_MIN ? 'Tournez encore un peu la tête' : 'Un peu moins tourné');
    }
    // Bonne position : on la tient un court instant, puis la photo part toute seule.
    setTip('Parfait, ne bougez plus…'); setOk(true);
    if (holdSince.current === null) { holdSince.current = Date.now(); ring.value = 0; ring.value = withTiming(1, { duration: HOLD_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }); }
    else if (Date.now() - holdSince.current >= HOLD_MS) { if (step.target === 'side') firstSide.current = sign; void captureNative(); }
  }
  // Analyseur créé une seule fois : la fonction appelée passe par une référence, sinon la caméra se rebranche à chaque image.
  const onFacesRef = useRef(onFaces); onFacesRef.current = onFaces;
  const faceOptions = useMemo(() => ({ performanceMode: 'fast', runClassifications: false, runLandmarks: false, runContours: false, onFacesDetected: (f: never) => onFacesRef.current(f), onError: () => {} }), []);
  // On ne passe pas par useFaceDetectorOutput : il recrée la sortie à chaque rendu (« ...options » est un nouvel objet),
  // ce qui reconfigure la caméra en boucle et fait échouer les photos (« Camera is closed »).
  const faceOutput = useMemo(() => FD ? FD.createFaceDetectorOutput({ ...faceOptions, outputResolution: 'preview' } as never) : undefined, [faceOptions]);
  const outputs = useMemo(() => [photoOutput, faceOutput].filter(Boolean), [photoOutput, faceOutput]);
  // Caméra figée : un rafraîchissement de l'écran (horloge, compteurs…) ne doit jamais la reconfigurer, sinon elle se ferme
  // et se rouvre et la photo échoue (« Camera is closed »). Elle ne change que si l'appareil ou les sorties changent.
  const deviceId = (device as { id?: string } | undefined)?.id;
  const cameraEl = useMemo(() => NativeCamera && device && photoOutput && faceOutput ? <NativeCamera style={CAM_STYLE} device="front" isActive outputs={outputs} /> : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deviceId, outputs]);

  // ---------- Repli sans détection : compte à rebours ----------
  const camera = useRef<CameraView>(null), [ready, setReady] = useState(false);
  // Sans détection (Expo Go) : pas de compte à rebours, la photo se prend au toucher du déclencheur.
  void ready;
  async function captureFallback() {
    if (shooting || !camera.current) return;
    setShooting(true); setError(''); flashNow();
    try { const s = await camera.current.takePictureAsync({ quality: 0.75, shutterSound: false }); if (!s?.uri) throw new Error('La photo n’a pas pu être prise.'); await keep(s.uri); await FileSystem.deleteAsync(s.uri, { idempotent: true }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Capture impossible'); }
    finally { setShooting(false); }
  }

  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: 226 * (1 - ring.value) }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));
  const ovalStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  // Jauge : -45° … +45°, zone cible en surbrillance, curseur = rotation actuelle (affichage en miroir).
  const target = step.target === 'front' ? [-FRONT, FRONT] : [SIDE_MIN, SIDE_MAX];
  const pos = (v: number) => `${((Math.max(-45, Math.min(45, -v)) + 45) / 90) * 100}%` as const;

  return <View style={{ flex: 1 }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
    {native && device && permission?.hasPermission && photoOutput && faceOutput
      ? cameraEl
      : native ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Spinner color="#fff" /></View>
      : <CameraView ref={camera} facing="front" style={{ flex: 1, transform: [{ scaleX: -1 }] }} onCameraReady={() => setReady(true)} />}
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#fff' }, flashStyle]} />
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, ovalStyle]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 160" preserveAspectRatio="xMidYMid slice"><Ellipse cx="50" cy="70" rx="30" ry="40" stroke={ok ? '#5fcf93' : '#fff'} strokeWidth={ok ? 1.2 : 0.8} strokeDasharray={ok ? undefined : '3 2'} fill="none" /></Svg>
    </Animated.View>

    {/* Barre d'étapes */}
    <View style={{ position: 'absolute', top: insets.top + 66, left: 16, right: 16, flexDirection: 'row', gap: 6 }}>{steps.map((_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < photos.length ? c.accent : i === photos.length ? '#fff' : 'rgba(255,255,255,0.3)' }} />)}</View>

    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 24, paddingHorizontal: 20, paddingTop: 20, gap: 14, alignItems: 'center', backgroundColor: 'rgba(13,11,20,0.6)' }}>
      <View style={{ alignItems: 'center', gap: 3 }}>
        <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700' }}>PHOTO {Math.min(photos.length + 1, steps.length)} / {steps.length}</Text>
        <Text style={{ color: '#fff', fontSize: 21, fontWeight: '700', textAlign: 'center' }}>{step.title}</Text>
        <Text style={{ color: ok ? '#5fcf93' : 'rgba(255,255,255,0.8)', fontSize: 14, fontWeight: ok ? '700' : '500', textAlign: 'center' }}>{native ? tip : step.hint}</Text>
      </View>
      {native && <View style={{ width: '100%', gap: 6 }}>
        {/* Jauge de rotation */}
        <View style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'visible' }}>
          {step.target === 'front'
            ? <View style={{ position: 'absolute', left: pos(target[1]!), width: `${(target[1]! - target[0]!) / 90 * 100}%`, top: 0, bottom: 0, borderRadius: 5, backgroundColor: 'rgba(95,207,147,0.45)' }} />
            : <><View style={{ position: 'absolute', left: pos(target[1]!), width: `${(target[1]! - target[0]!) / 90 * 100}%`, top: 0, bottom: 0, borderRadius: 5, backgroundColor: 'rgba(95,207,147,0.45)' }} /><View style={{ position: 'absolute', left: pos(-target[0]!), width: `${(target[1]! - target[0]!) / 90 * 100}%`, top: 0, bottom: 0, borderRadius: 5, backgroundColor: 'rgba(95,207,147,0.45)' }} /></>}
          <View style={{ position: 'absolute', left: '50%', top: -3, width: 2, height: 16, marginLeft: -1, backgroundColor: 'rgba(255,255,255,0.5)' }} />
          {yaw !== null && <View style={{ position: 'absolute', left: pos(yaw), top: -5, width: 20, height: 20, marginLeft: -10, borderRadius: 10, backgroundColor: ok ? '#5fcf93' : '#fff', borderWidth: 3, borderColor: c.accent }} />}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11 }}>Gauche</Text><Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11 }}>Face</Text><Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11 }}>Droite</Text></View>
      </View>}
      {error ? <Text style={{ color: '#ffb4ab', textAlign: 'center' }}>{error}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Prendre la photo maintenant" disabled={shooting} onPress={() => void (native ? captureNative() : captureFallback())} style={{ width: 84, height: 84, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={84} height={84} style={{ position: 'absolute' }}><Circle cx="42" cy="42" r="36" stroke="rgba(255,255,255,0.25)" strokeWidth="5" fill="none" /><AnimatedCircle cx="42" cy="42" r="36" stroke={native ? '#5fcf93' : c.accent} strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray="226" animatedProps={ringProps} transform="rotate(-90 42 42)" /></Svg>
        <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>{shooting ? <Spinner color={c.accent} /> : <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: ok ? '#5fcf93' : c.accent }} />}</View>
      </Pressable>
      <Text style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>{native ? 'Photo automatique dès que la position est bonne' : 'Touchez le bouton pour prendre la photo (détection disponible dans l’app installée)'}</Text>
    </View>
  </View>;
}
