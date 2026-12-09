// Thème de fête : le serveur dit quelle fête est active (Noël, Nouvel An, jour férié) ; l'app change ses couleurs,
// pare le logo et les cartes, fait tomber la neige ou les confettis, et fête chaque action réussie. Rien en dehors des fêtes.
// Noël KiT Hub : nuit violette étoilée, guirlande d'ampoules sur l'arc du logo, vrais flocons, boules qui se balancent.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { Festive } from '@kit-pulse/contracts';
import { api } from './api';

const FestiveContext = createContext<Festive | null>(null);
export const useFestive = () => useContext(FestiveContext);

/** Charge la fête du jour au démarrage et à chaque retour dans l'app. */
export function FestiveProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Festive | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => api<{ theme: Festive | null }>('GET', '/attendance/festive').then((r) => { if (live) setTheme(r.theme ?? null); }).catch(() => { /* sans réseau : thème habituel */ });
    load();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') load(); });
    return () => { live = false; sub.remove(); };
  }, []);
  return <FestiveContext.Provider value={theme}>{children}</FestiveContext.Provider>;
}

/* ---------- Fête d'une action réussie : les décors s'y abonnent (ampoules du logo qui s'allument une à une) ---------- */
const listeners = new Set<() => void>();
export function celebrate() { listeners.forEach((l) => l()); }
function useCelebration() {
  const [n, setN] = useState(0);
  useEffect(() => { const l = () => setN((x) => x + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return n;
}

// Suite pseudo-aléatoire stable : les décors ne sautent pas d'un rendu à l'autre.
const rand = (i: number, salt = 1) => { const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453; return x - Math.floor(x); };

/* ---------- Flocon à six branches (contour bleuté : visible aussi sur fond clair) ---------- */
const FLAKE = (() => {
  let d = '';
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a), p = (r: number, da = 0) => `${(12 + r * Math.cos(a + da)).toFixed(2)} ${(12 + r * Math.sin(a + da)).toFixed(2)}`;
    d += `M12 12 L${(12 + 10 * c).toFixed(2)} ${(12 + 10 * s).toFixed(2)} `;
    d += `M${p(5.5)} L${p(8.2, 0.42)} M${p(5.5)} L${p(8.2, -0.42)} `; // branches
    d += `M${p(3)} L${p(4.6, 0.6)} M${p(3)} L${p(4.6, -0.6)} `;
  }
  return d;
})();
function Snowflake({ size, soft = false }: { size: number; soft?: boolean }) {
  if (soft) return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#ffffff', borderWidth: 1, borderColor: 'rgba(150,170,210,0.55)', opacity: 0.9 }} />;
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d={FLAKE} stroke="rgba(120,140,190,0.55)" strokeWidth={2.6} strokeLinecap="round" fill="none" />
    <Path d={FLAKE} stroke="#ffffff" strokeWidth={1.3} strokeLinecap="round" fill="none" />
    <Circle cx={12} cy={12} r={1.6} fill="#ffffff" />
  </Svg>;
}

function Particle({ kind, color, size, i }: { kind: Festive['particles']; color: string; size: number; i: number }) {
  if (kind === 'snow') return <Snowflake size={size} soft={i % 3 === 0} />;
  if (kind === 'confetti') return <View style={{ width: size * 0.6, height: size * 1.3, borderRadius: 1.5, backgroundColor: color }} />;
  return <Text style={{ color, fontSize: size * 1.6, lineHeight: size * 1.8 }}>✦</Text>;
}

function Falling({ i, theme, width, height }: { i: number; theme: Festive; width: number; height: number }) {
  const t = useSharedValue(0);
  const near = theme.particles === 'snow' && i % 5 === 1; // quelques gros flocons au premier plan
  const x = rand(i) * width, size = near ? 18 + rand(i, 2) * 8 : theme.particles === 'snow' ? (i % 3 === 0 ? 4 + rand(i, 2) * 4 : 9 + rand(i, 2) * 7) : 4 + rand(i, 2) * 6;
  const duration = (near ? 9000 : 13000) + rand(i, 3) * 9000, sway = 10 + rand(i, 4) * 28, spin = rand(i, 5) > 0.5 ? 1 : -1;
  const color = theme.sparkle[i % theme.sparkle.length]!;
  useEffect(() => { t.value = withDelay(rand(i, 6) * duration, withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1)); }, [t, i, duration]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -30 + t.value * (height + 60) }, { translateX: x + Math.sin(t.value * Math.PI * 4 + i) * sway }, { rotate: `${t.value * (theme.particles === 'snow' ? 160 : 720) * spin}deg` }],
    opacity: t.value < 0.04 ? t.value * 25 : t.value > 0.92 ? (1 - t.value) * 12 : 1,
  }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, style]}><Particle kind={theme.particles} color={color} size={size} i={i} /></Animated.View>;
}

/** Neige, confettis ou étoiles qui tombent doucement sur l'écran (rien si « animations réduites »). */
export function FestiveSky({ count = 22 }: { count?: number }) {
  const theme = useFestive(), reduced = useReducedMotion(), { width, height } = useWindowDimensions();
  if (!theme || reduced) return null;
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>{Array.from({ length: count }, (_, i) => <Falling key={i} i={i} theme={theme} width={width} height={height} />)}</View>;
}

/* ---------- Ampoule lumineuse qui scintille (et s'allume en vague lors d'une fête) ---------- */
function Bulb({ x, y, size, color, i, wave }: { x: number; y: number; size: number; color: string; i: number; wave: number }) {
  const glow = useSharedValue(0.55);
  useEffect(() => { glow.value = withDelay(rand(i, 9) * 1400, withRepeat(withSequence(withTiming(1, { duration: 900 + rand(i, 10) * 900 }), withTiming(0.45, { duration: 900 + rand(i, 11) * 900 })), -1, true)); }, [glow, i]);
  useEffect(() => { if (wave) glow.value = withDelay(i * 90, withSequence(withTiming(0.1, { duration: 80 }), withTiming(1.35, { duration: 220 }), withTiming(0.55, { duration: 700 }), withRepeat(withSequence(withTiming(1, { duration: 1100 }), withTiming(0.45, { duration: 1100 })), -1, true))); }, [wave, glow, i]);
  const halo = useAnimatedStyle(() => ({ opacity: Math.min(1, glow.value) * 0.55, transform: [{ scale: 0.8 + glow.value * 0.5 }] }));
  const core = useAnimatedStyle(() => ({ opacity: 0.55 + Math.min(1, glow.value) * 0.45 }));
  return <View pointerEvents="none" style={{ position: 'absolute', left: x - size, top: y - size / 2, width: size * 2, height: size * 2, alignItems: 'center', justifyContent: 'center' }}>
    <Animated.View style={[{ position: 'absolute', width: size * 2, height: size * 2, borderRadius: size, backgroundColor: color }, halo]} />
    <View style={{ position: 'absolute', top: size * 0.32, width: size * 0.5, height: size * 0.36, borderRadius: 1.5, backgroundColor: '#5b5670' }} />
    <Animated.View style={[{ width: size * 0.9, height: size * 1.15, borderRadius: size * 0.45, backgroundColor: color, borderWidth: 0.8, borderColor: 'rgba(255,255,255,0.7)' }, core]} />
  </View>;
}
const BULB_COLORS = ['#f4c542', '#12c6e0', '#ff8fb1', '#ffffff', '#b9a6ff'];

/** Points de l'arc cyan du logo (image 525 × 217), du bas gauche vers la droite. */
const ARC: [number, number][] = [[18, 108], [38, 72], [68, 44], [105, 24], [148, 11], [195, 6], [242, 8], [287, 17], [328, 32], [366, 50], [400, 70]];

/** Décor du logo : ampoules sur l'arc (Noël), étincelles (Nouvel An), guirlande (autres fêtes). */
export function LogoDecor({ height, width }: { height: number; width: number }) {
  // height : hauteur de la marque seule (l'arc est dans sa partie haute)
  const theme = useFestive(), wave = useCelebration();
  if (!theme) return null;
  if (theme.logo === 'bulbs') {
    const k = width / 525, size = Math.max(3, width * 0.024);
    return <View pointerEvents="none" style={StyleSheet.absoluteFill}>{ARC.map(([x, y], i) => <Bulb key={i} i={i} x={x * k} y={y * k + size * 0.2} size={size} color={BULB_COLORS[i % BULB_COLORS.length]!} wave={wave} />)}</View>;
  }
  if (theme.logo === 'sparkles') return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    {[[-0.06, -0.35, 0.42], [0.86, -0.3, 0.32], [1.0, 0.55, 0.24], [0.42, -0.42, 0.2]].map(([x, y, s], i) => <View key={i} style={{ position: 'absolute', left: width * x!, top: height * y! }}>
      <Svg width={height * s!} height={height * s!} viewBox="0 0 20 20"><Path d="M10 0 L12 8 L20 10 L12 12 L10 20 L8 12 L0 10 L8 8 Z" fill={theme.sparkle[i % theme.sparkle.length]} /></Svg>
    </View>)}
  </View>;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: -height * 0.28 }}>
    <Svg width={width} height={height * 0.4} viewBox="0 0 100 20" preserveAspectRatio="none">
      <Path d="M2 3 Q50 22 98 3" stroke={theme.colors.accent} strokeWidth="1" fill="none" />
      {[10, 24, 38, 50, 62, 76, 90].map((x, i) => <Circle key={x} cx={x} cy={3 + 15 * (1 - ((x - 50) / 48) ** 2) * 0.85} r="3" fill={theme.sparkle[i % theme.sparkle.length]} />)}
    </Svg>
  </View>;
}

/* ---------- Guirlande lumineuse en haut de l'écran ---------- */
export function FestiveGarland() {
  const theme = useFestive(), { width } = useWindowDimensions(), wave = useCelebration();
  const H = 30, spans = 3, per = 6;
  const bulbs = useMemo(() => {
    const out: { x: number; y: number }[] = [];
    for (let sIdx = 0; sIdx < spans; sIdx++) for (let j = 1; j < per; j++) {
      const t = j / per, x = (sIdx + t) * (width / spans);
      out.push({ x, y: 4 + 4 * (H - 10) * t * (1 - t) });
    }
    return out;
  }, [width]);
  if (!theme || theme.id !== 'noel') return null;
  const seg = width / spans;
  const wire = Array.from({ length: spans }, (_, sIdx) => `M${sIdx * seg} 4 Q${(sIdx + 0.5) * seg} ${4 + 2 * (H - 10)} ${(sIdx + 1) * seg} 4`).join(' ');
  return <View pointerEvents="none" style={{ height: H + 8, marginTop: -4 }}>
    <Svg width={width} height={H} style={{ position: 'absolute' }}><Path d={wire} stroke="#3d3654" strokeWidth={1.4} fill="none" /></Svg>
    {bulbs.map((b, i) => <Bulb key={i} i={i + 20} x={b.x} y={b.y + 3} size={6} color={BULB_COLORS[i % BULB_COLORS.length]!} wave={wave} />)}
  </View>;
}

/* ---------- Éclat de fête (action réussie), au centre de l'élément ---------- */
function Spark({ i, n, theme }: { i: number; n: number; theme: Festive }) {
  const t = useSharedValue(0);
  const angle = (i / n) * Math.PI * 2 + rand(i, 7) * 0.5, dist = 46 + rand(i, 8) * 40;
  useEffect(() => { t.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }); }, [t]);
  const style = useAnimatedStyle(() => ({ opacity: 1 - t.value, transform: [{ translateX: Math.cos(angle) * dist * t.value }, { translateY: Math.sin(angle) * dist * t.value + t.value * t.value * 24 }, { rotate: `${t.value * 300}deg` }, { scale: 1 - t.value * 0.4 }] }));
  const color = theme.sparkle[i % theme.sparkle.length]!;
  return <Animated.View style={[{ position: 'absolute' }, style]}>{theme.particles === 'snow' && i % 2 ? <Snowflake size={11} /> : <Particle kind={theme.particles === 'snow' ? 'stars' : theme.particles} color={color} size={6} i={i} />}</Animated.View>;
}
export function FestiveBurst({ n = 14 }: { n?: number }) {
  const theme = useFestive(), reduced = useReducedMotion();
  useEffect(() => { if (theme) celebrate(); }, [theme]);
  if (!theme || reduced) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', top: '50%', left: '50%' }}>{Array.from({ length: n }, (_, i) => <Spark key={i} i={i} n={n} theme={theme} />)}</View>;
}

/* ---------- Carte mise en avant : nuit étoilée, lune, neige déposée sur le bord, boules qui se balancent ---------- */
function Bauble({ left, length, color, i }: { left: `${number}%`; length: number; color: string; i: number }) {
  const t = useSharedValue(0);
  useEffect(() => { t.value = withRepeat(withSequence(withTiming(1, { duration: 1600 + i * 300, easing: Easing.inOut(Easing.sin) }), withTiming(-1, { duration: 1600 + i * 300, easing: Easing.inOut(Easing.sin) })), -1, true); }, [t, i]);
  const swing = useAnimatedStyle(() => ({ transform: [{ translateY: -length / 2 }, { rotate: `${t.value * 7}deg` }, { translateY: length / 2 }] }));
  return <Animated.View style={[{ position: 'absolute', top: 0, left, alignItems: 'center' }, swing]}>
    <View style={{ width: 1, height: length, backgroundColor: 'rgba(255,255,255,0.55)' }} />
    <View style={{ width: 7, height: 4, borderRadius: 1, backgroundColor: '#d9a521' }} />
    <Svg width={22} height={22} viewBox="0 0 22 22">
      <Defs><RadialGradient id={`bb${i}`} cx="35%" cy="35%" r="70%"><Stop offset="0" stopColor="#ffffff" stopOpacity={0.9} /><Stop offset="0.35" stopColor={color} /><Stop offset="1" stopColor={color} stopOpacity={0.75} /></RadialGradient></Defs>
      <Circle cx={11} cy={11} r={10} fill={`url(#bb${i})`} />
      <Path d="M2.5 9 Q11 13 19.5 9" stroke="rgba(255,255,255,0.6)" strokeWidth={1} fill="none" />
    </Svg>
  </Animated.View>;
}
function Twinkle({ x, y, i }: { x: number; y: number; i: number }) {
  const t = useSharedValue(0.3);
  useEffect(() => { t.value = withDelay(rand(i, 14) * 2000, withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0.25, { duration: 1300 })), -1, true)); }, [t, i]);
  const st = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ scale: 0.7 + t.value * 0.5 }] }));
  return <Animated.Text style={[{ position: 'absolute', left: `${x}%`, top: `${y}%`, color: i % 3 ? '#ffffff' : '#f4c542', fontSize: 9 + rand(i, 15) * 6 }, st]}>✦</Animated.Text>;
}
export function FestiveCardBackground() {
  const theme = useFestive();
  const dots = useMemo(() => Array.from({ length: 26 }, (_, i) => ({ x: rand(i, 11) * 100, y: rand(i, 12) * 100, r: 0.25 + rand(i, 13) * 0.6 })), []);
  if (!theme) return null;
  const [a, b] = theme.colors.hero, noel = theme.id === 'noel';
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
      <Defs><LinearGradient id="festive-hero" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={a} /><Stop offset="1" stopColor={b} /></LinearGradient></Defs>
      <Rect x="0" y="0" width="100" height="100" fill="url(#festive-hero)" />
      {dots.map((d, i) => <Circle key={i} cx={d.x} cy={d.y} r={d.r} fill={noel ? '#ffffff' : theme.sparkle[i % theme.sparkle.length]} opacity={noel ? 0.55 : 0.45} />)}
    </Svg>
    {noel && <>
      {/* Lune */}
      <View style={{ position: 'absolute', right: 26, top: 22 }}><Svg width={30} height={30} viewBox="0 0 30 30"><Circle cx={15} cy={15} r={11} fill="#fff6d6" opacity={0.95} /><Circle cx={20} cy={11} r={10} fill={a} /></Svg></View>
      {[[12, 30], [44, 16], [70, 58], [86, 74], [28, 70], [58, 34]].map(([x, y], i) => <Twinkle key={i} x={x!} y={y!} i={i} />)}
      {/* Neige déposée sur le bord haut */}
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0 }}><Svg width="100%" height={16} viewBox="0 0 100 16" preserveAspectRatio="none">
        <Path d="M0 0 H100 V5 Q96 9 92 6 Q88 3 84 7 Q80 12 76 7 Q72 3 67 6 Q62 9 58 5 Q54 2 50 6 Q46 10 42 6 Q38 3 33 6 Q28 10 24 6 Q20 3 16 7 Q12 11 8 6 Q4 3 0 6 Z" fill="#ffffff" opacity={0.95} />
        <Circle cx={76} cy={10} r={1.4} fill="#ffffff" /><Circle cx={24} cy={9.5} r={1.1} fill="#ffffff" /><Circle cx={50} cy={9.5} r={1.2} fill="#ffffff" />
      </Svg></View>
      <Bauble left="62%" length={22} color="#d9a521" i={0} />
      <Bauble left="74%" length={36} color="#12c6e0" i={1} />
      <Bauble left="84%" length={16} color="#ff8fb1" i={2} />
    </>}
  </View>;
}

/** Message de fête (en-tête de l'accueil). */
export function FestiveGreeting() {
  const theme = useFestive();
  if (!theme) return null;
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', backgroundColor: theme.colors.accentSoft, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: theme.colors.accent2Soft }}>
    <Text style={{ fontSize: 13 }}>{theme.emoji}</Text>
    <Text style={{ color: theme.colors.accentInk, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>{theme.greeting}</Text>
  </View>;
}
