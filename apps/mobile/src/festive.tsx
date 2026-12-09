// Thème de fête (app) : le serveur dit quelle fête est active ; chaque fête a ses couleurs, son décor de logo,
// sa scène animée (carte mise en avant et bandeau), ses particules, son reflet sur les boutons et son message.
// Mêmes dessins que le web (festiveShapes). Rien en dehors des fêtes ; animations coupées si « animations réduites ».
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  along, CRESCENT_PATH, FLAKE_PATH, FLAME_CORE_PATH, FLAME_PATH, GEAR_PATH, LANTERN_BODY_PATH, LANTERN_CAP_PATH, LANTERN_FOOT_PATH, LANTERN_WINDOWS_PATH,
  LOGO_ARC, LOGO_ARC_END, LOGO_FULL_BOX, LOGO_I_DOT_PT, LOGO_MARK_BOX, PETAL_PATH, SPARKLE_PATH, STAR5_PATH, STAR8_PATH, type Festive,
} from '@kit-pulse/contracts';
import { api } from './api';

const FestiveContext = createContext<Festive | null>(null);
export const useFestive = () => useContext(FestiveContext);

const reloaders = new Set<() => void>();
/** Recharge le thème tout de suite (après un changement dans l'administration). */
export function refreshFestive() { reloaders.forEach((l) => l()); }

/** Charge la fête du jour au démarrage et à chaque retour dans l'app. */
export function FestiveProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Festive | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => api<{ theme: Festive | null }>('GET', '/attendance/festive').then((r) => { if (live) setTheme(r.theme ?? null); }).catch(() => { /* sans réseau : thème habituel */ });
    load();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') load(); });
    reloaders.add(load);
    return () => { live = false; sub.remove(); reloaders.delete(load); };
  }, []);
  return <FestiveContext.Provider value={theme}>{children}</FestiveContext.Provider>;
}

/* ---------- Action réussie : les décors du logo s'y abonnent (vague de lumière) ---------- */
const listeners = new Set<() => void>();
export function celebrate() { listeners.forEach((l) => l()); }
function useCelebration() {
  const [n, setN] = useState(0);
  useEffect(() => { const l = () => setN((x) => x + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return n;
}

// Suite pseudo-aléatoire stable : les décors ne sautent pas d'un rendu à l'autre.
const rand = (i: number, salt = 1) => { const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453; return x - Math.floor(x); };
const pick = (t: Festive, i: number) => t.sparkle[i % t.sparkle.length]!;

/* ---------- Boucles d'animation ---------- */
/** 0 → 1 en boucle (linéaire). */
function useLoop(duration: number, delay = 0) {
  const t = useSharedValue(0);
  useEffect(() => { t.value = withDelay(delay, withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1)); }, [t, duration, delay]);
  return t;
}
/** -1 ↔ 1 en va-et-vient doux. */
function useSwing(duration: number, delay = 0) {
  const t = useSharedValue(-1);
  useEffect(() => { t.value = withDelay(delay, withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true)); }, [t, duration, delay]);
  return t;
}
/** Scintillement min ↔ 1, avec un éclat lors d'une action réussie (wave). */
function useGlow(i: number, wave: number, min = 0.45, period = 1100) {
  const g = useSharedValue(min);
  const breathe = () => withRepeat(withSequence(withTiming(1, { duration: period + rand(i, 10) * period }), withTiming(min, { duration: period + rand(i, 11) * period })), -1, true);
  useEffect(() => { g.value = withDelay(rand(i, 9) * 1400, breathe()); }, [g, i]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wave) g.value = withDelay(i * 80, withSequence(withTiming(0.1, { duration: 80 }), withTiming(1.5, { duration: 230 }), withTiming(min, { duration: 650 }), breathe())); }, [wave, g, i]); // eslint-disable-line react-hooks/exhaustive-deps
  return g;
}

/* ---------- Petites formes (mêmes tracés que le web) ---------- */
function Shape({ d, size, fill, stroke, h = 24, evenOdd = false }: { d: string; size: number; fill: string; stroke?: string; h?: number; evenOdd?: boolean }) {
  return <Svg width={size} height={(size * h) / 24} viewBox={`0 0 24 ${h}`}><Path d={d} fill={fill} fillRule={evenOdd ? 'evenodd' : 'nonzero'} stroke={stroke} strokeWidth={stroke ? 1 : 0} /></Svg>;
}
function Snowflake({ size, soft = false }: { size: number; soft?: boolean }) {
  if (soft) return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#ffffff', borderWidth: 1, borderColor: 'rgba(150,170,210,0.55)', opacity: 0.9 }} />;
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d={FLAKE_PATH} stroke="rgba(120,140,190,0.55)" strokeWidth={2.6} strokeLinecap="round" fill="none" />
    <Path d={FLAKE_PATH} stroke="#ffffff" strokeWidth={1.3} strokeLinecap="round" fill="none" />
    <Circle cx={12} cy={12} r={1.6} fill="#ffffff" />
  </Svg>;
}
function FlameShape({ size }: { size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={FLAME_PATH} fill="#ffb347" /><Path d={FLAME_CORE_PATH} fill="#fff4cf" /></Svg>;
}
function CrescentShape({ size, color }: { size: number; color: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={CRESCENT_PATH} fill={color} /><G transform="translate(15.5 4) scale(0.32)"><Path d={STAR5_PATH} fill={color} /></G></Svg>;
}
function LanternShape({ size, color, glow = '#ffe8a3' }: { size: number; color: string; glow?: string }) {
  return <Svg width={size} height={size * 1.5} viewBox="0 0 24 36">
    <Path d={LANTERN_CAP_PATH} fill={color} /><Path d={LANTERN_BODY_PATH} fill={color} /><Path d={LANTERN_WINDOWS_PATH} fill={glow} /><Path d={LANTERN_FOOT_PATH} fill={color} /><Circle cx={12} cy={35} r={1.2} fill={color} />
  </Svg>;
}
/** Halo doux (dégradé radial). */
function Halo({ size, color, opacity = 0.6, id }: { size: number; color: string; opacity?: number; id: string }) {
  return <Svg width={size} height={size}><Defs><RadialGradient id={id} cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor={color} stopOpacity={opacity} /><Stop offset="1" stopColor={color} stopOpacity={0} /></RadialGradient></Defs><Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} /></Svg>;
}

/* ================= Particules sur tout l'écran ================= */
function Particle({ kind, color, size, i }: { kind: Festive['particles']; color: string; size: number; i: number }) {
  switch (kind) {
    case 'snow': return <Snowflake size={size} soft={i % 3 === 0} />;
    case 'confetti': return <View style={{ width: size * 0.6, height: size * 1.3, borderRadius: 1.5, backgroundColor: color }} />;
    case 'petals': return <Shape d={PETAL_PATH} size={size} fill={color} stroke="rgba(160,170,200,0.45)" />;
    case 'stars': return <Shape d={SPARKLE_PATH} size={size} fill={color} />;
    case 'blocks': return i % 3 === 0 ? <Shape d="M12 3 L22 21 L2 21 Z" size={size * 1.1} fill={color} /> : <View style={{ width: size, height: size, borderRadius: 1.5, backgroundColor: color, opacity: 0.9 }} />;
    case 'embers': return <View style={{ width: size * 3, height: size * 3, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size * 3, height: size * 3, borderRadius: size * 1.5, backgroundColor: color, opacity: 0.22 }} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>;
  }
}
function Falling({ i, theme, width, height }: { i: number; theme: Festive; width: number; height: number }) {
  const k = theme.particles, rise = k === 'embers', t = useSharedValue(0);
  const near = k === 'snow' && i % 5 === 1; // quelques gros flocons au premier plan
  const r = rand(i, 2);
  const size = k === 'snow' ? (near ? 18 + r * 8 : i % 3 === 0 ? 4 + r * 4 : 9 + r * 7) : k === 'petals' ? 11 + r * 8 : k === 'embers' ? 2.5 + r * 3 : k === 'stars' ? 8 + r * 9 : 5 + r * 5;
  const duration = (rise ? 7000 : k === 'petals' ? 12000 : near ? 9000 : 13000) + rand(i, 3) * 9000, sway = 10 + rand(i, 4) * 28, spin = rand(i, 5) > 0.5 ? 1 : -1;
  const turn = k === 'snow' ? 160 : k === 'petals' ? 320 : k === 'stars' ? 120 : k === 'embers' ? 0 : 720;
  const x = rand(i) * width, color = pick(theme, i), flip = k === 'confetti' || k === 'petals';
  useEffect(() => { t.value = withDelay(rand(i, 6) * duration, withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1)); }, [t, i, duration]);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: rise ? height + 10 - t.value * height * 0.75 : -30 + t.value * (height + 60) },
      { translateX: x + Math.sin(t.value * Math.PI * (rise ? 3 : 4) + i) * sway },
      { rotate: `${t.value * turn * spin}deg` },
      { scaleX: flip ? Math.cos(t.value * Math.PI * 10 + i) : 1 },
    ],
    opacity: rise ? (t.value < 0.1 ? t.value * 9 : (1 - t.value) * 1.1) : t.value < 0.04 ? t.value * 25 : t.value > 0.92 ? (1 - t.value) * 12 : 1,
  }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, style]}><Particle kind={k} color={color} size={size} i={i} /></Animated.View>;
}
/** Neige, confettis, pétales, braises, cubes ou étoiles selon la fête (rien si « animations réduites »). */
export function FestiveSky({ count }: { count?: number }) {
  const theme = useFestive(), reduced = useReducedMotion(), { width, height } = useWindowDimensions();
  if (!theme || reduced) return null;
  const n = count ?? (theme.particles === 'snow' ? 22 : theme.particles === 'embers' ? 16 : 18);
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>{Array.from({ length: n }, (_, i) => <Falling key={`${theme.id}-${i}`} i={i} theme={theme} width={width} height={height} />)}</View>;
}

/* ================= Décor du logo ================= */
const BULB_COLORS = ['#f4c542', '#12c6e0', '#ff8fb1', '#ffffff', '#b9a6ff'];
function Bulb({ x, y, size, color, i, wave }: { x: number; y: number; size: number; color: string; i: number; wave: number }) {
  const glow = useGlow(i, wave);
  const halo = useAnimatedStyle(() => ({ opacity: Math.min(1, glow.value) * 0.55, transform: [{ scale: 0.8 + glow.value * 0.5 }] }));
  const core = useAnimatedStyle(() => ({ opacity: 0.55 + Math.min(1, glow.value) * 0.45 }));
  return <View pointerEvents="none" style={{ position: 'absolute', left: x - size, top: y - size / 2, width: size * 2, height: size * 2, alignItems: 'center', justifyContent: 'center' }}>
    <Animated.View style={[{ position: 'absolute', width: size * 2, height: size * 2, borderRadius: size, backgroundColor: color }, halo]} />
    <View style={{ position: 'absolute', top: size * 0.32, width: size * 0.5, height: size * 0.36, borderRadius: 1.5, backgroundColor: '#5b5670' }} />
    <Animated.View style={[{ width: size * 0.9, height: size * 1.15, borderRadius: size * 0.45, backgroundColor: color, borderWidth: 0.8, borderColor: 'rgba(255,255,255,0.7)' }, core]} />
  </View>;
}
/** Point lumineux qui scintille (étincelle, étoile), centré en (x, y). */
function Twinkler({ x, y, size, i, wave, spin = 0, min = 0.3, period = 900, children }: { x: number; y: number; size: number; i: number; wave: number; spin?: number; min?: number; period?: number; children: ReactNode }) {
  const g = useGlow(i, wave, min, period);
  const st = useAnimatedStyle(() => ({ opacity: Math.min(1, 0.15 + g.value), transform: [{ scale: 0.55 + g.value * 0.55 }, { rotate: `${g.value * spin}deg` }] }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size }, st]}>{children}</Animated.View>;
}
function LogoFlame({ x, y, size }: { x: number; y: number; size: number }) {
  const flick = useLoop(170), sway = useSwing(2200);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${sway.value * 5}deg` }, { scaleY: 0.94 + Math.abs(Math.sin(flick.value * Math.PI)) * 0.1 }, { scaleX: 1.02 - Math.abs(Math.sin(flick.value * Math.PI)) * 0.05 }] }));
  const glow = useAnimatedStyle(() => ({ opacity: 0.55 + Math.abs(Math.sin(flick.value * Math.PI)) * 0.25 }));
  return <View pointerEvents="none" style={{ position: 'absolute', left: x - size, top: y - size * 1.35, width: size * 2, height: size * 2, alignItems: 'center', justifyContent: 'flex-end' }}>
    <Animated.View style={[{ position: 'absolute', top: 0 }, glow]}><Halo size={size * 2} color="#ffb347" id="logo-flame" /></Animated.View>
    <Animated.View style={[{ transformOrigin: 'bottom', marginBottom: size * 0.42 }, st]}><FlameShape size={size} /></Animated.View>
  </View>;
}
function LogoGear({ x, y, size, color }: { x: number; y: number; size: number; color: string }) {
  const t = useLoop(9000);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.value * 360}deg` }] }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2 }, st]}><Shape d={GEAR_PATH} size={size} fill={color} evenOdd /></Animated.View>;
}
function LogoCrescent({ x, y, size, color }: { x: number; y: number; size: number; color: string }) {
  const g = useSwing(2600);
  const st = useAnimatedStyle(() => ({ opacity: 0.55 + g.value * 0.35 }));
  return <View pointerEvents="none" style={{ position: 'absolute', left: x - size, top: y - size, width: size * 2, height: size * 2, alignItems: 'center', justifyContent: 'center' }}>
    <Animated.View style={[{ position: 'absolute' }, st]}><Halo size={size * 2} color={color} opacity={0.5} id="logo-crescent" /></Animated.View>
    <CrescentShape size={size} color={color} />
  </View>;
}

/** Décor posé sur le logo SVG (même repère) : ampoules, étincelles, douze étoiles, flamme, croissant, engrenage. */
export function LogoDecor({ width, full = false }: { width: number; full?: boolean }) {
  const theme = useFestive(), wave = useCelebration();
  if (!theme) return null;
  const [bx, by, bw] = full ? LOGO_FULL_BOX : LOGO_MARK_BOX, k = width / bw, gold = theme.colors.accent2;
  const P = ([x, y]: readonly [number, number]): [number, number] => [(x - bx) * k, (y - by) * k];
  let body: ReactNode = null;
  switch (theme.logo) {
    case 'bulbs': { const size = Math.max(3, width * 0.024); body = LOGO_ARC.map((p, i) => { const [x, y] = P(p); return <Bulb key={i} i={i} x={x} y={y + size * 0.2} size={size} color={BULB_COLORS[i % BULB_COLORS.length]!} wave={wave} />; }); break; }
    case 'sparklers': body = LOGO_ARC.map((p, i) => { const [x, y] = P(p); const s = Math.max(i % 3 ? 5 : 7, width * (i % 3 ? 0.05 : 0.075)); return <Twinkler key={i} i={i} x={x} y={y} size={s} wave={wave} spin={45} min={0.15} period={700}><Shape d={SPARKLE_PATH} size={s} fill={pick(theme, i)} /></Twinkler>; }); break;
    case 'stars12': body = along(LOGO_ARC, 12).map((p, i) => { const [x, y] = P(p); const s = Math.max(5, width * 0.042); return <Twinkler key={i} i={i} x={x} y={y} size={s} wave={wave} min={0.7} period={1500}><Shape d={STAR5_PATH} size={s} fill={gold} stroke="rgba(255,255,255,0.6)" /></Twinkler>; }); break;
    case 'flame': body = <LogoFlame x={P(LOGO_I_DOT_PT)[0]} y={P(LOGO_I_DOT_PT)[1]} size={Math.max(9, width * 0.085)} />; break;
    case 'crescent': body = <LogoCrescent x={P(LOGO_ARC_END)[0]} y={P(LOGO_ARC_END)[1]} size={Math.max(10, width * 0.13)} color={gold} />; break;
    case 'gear': body = <LogoGear x={P(LOGO_ARC[0]!)[0]} y={P(LOGO_ARC[0]!)[1]} size={Math.max(9, width * 0.12)} color={gold} />; break;
  }
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>{body}</View>;
}

/* ================= Décor suspendu (guirlande, serpentins, lanternes) ================= */
function SwingingLantern({ left, length, size, color, i }: { left: number; length: number; size: number; color: string; i: number }) {
  const t = useSwing(1800 + i * 260, i * 200);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.value * 6}deg` }] }));
  return <Animated.View style={[{ position: 'absolute', top: 0, left: left - size / 2, alignItems: 'center', transformOrigin: 'top' }, st]}>
    <View style={{ width: 1, height: length, backgroundColor: 'rgba(255,255,255,0.5)' }} />
    <View><View style={{ position: 'absolute', left: -size * 0.5, top: -size * 0.2 }}><Halo size={size * 2} color="#ffd27a" opacity={0.45} id={`lh${i}`} /></View><LanternShape size={size} color={color} /></View>
  </Animated.View>;
}
function Hanging({ theme, width, wire = '#3d3654', height = 30 }: { theme: Festive; width: number; wire?: string; height?: number }) {
  const wave = useCelebration();
  const bulbs = useMemo(() => {
    const out: { x: number; y: number }[] = [], spans = 3, per = 6;
    for (let s = 0; s < spans; s++) for (let j = 1; j < per; j++) { const t = j / per; out.push({ x: (s + t) * (width / spans), y: 4 + 4 * (height - 10) * t * (1 - t) }); }
    return out;
  }, [width, height]);
  if (theme.garland === 'bulbs') {
    const seg = width / 3, d = [0, 1, 2].map((s) => `M${s * seg} 4 Q${(s + 0.5) * seg} ${4 + 2 * (height - 10)} ${(s + 1) * seg} 4`).join(' ');
    return <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height: height + 8 }}>
      <Svg width={width} height={height} style={{ position: 'absolute' }}><Path d={d} stroke={wire} strokeWidth={1.4} fill="none" /></Svg>
      {bulbs.map((b, i) => <Bulb key={i} i={i + 20} x={b.x} y={b.y + 3} size={6} color={BULB_COLORS[i % BULB_COLORS.length]!} wave={wave} />)}
    </View>;
  }
  if (theme.garland === 'streamers') {
    const n = Math.max(6, Math.round(width / 50)), w = width / n;
    return <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={width} height={34}>
      {[0, 1, 2].map((r) => <Path key={r} d={`M0 ${4 + r * 5} ${Array.from({ length: n }, (_, i) => `Q${i * w + w / 2} ${(i % 2 ? 22 : -4) + r * 5} ${(i + 1) * w} ${4 + r * 5}`).join(' ')}`} stroke={pick(theme, r)} strokeWidth={r === 1 ? 2.2 : 1.4} fill="none" opacity={0.9} />)}
      {Array.from({ length: n * 2 }, (_, i) => <Rect key={`c${i}`} x={rand(i, 31) * width} y={6 + rand(i, 32) * 22} width={3} height={5} rx={1} fill={pick(theme, i + 1)} transform={`rotate(${rand(i, 33) * 90 - 45} ${rand(i, 31) * width} ${6 + rand(i, 32) * 22})`} />)}
    </Svg></View>;
  }
  if (theme.garland === 'lanterns') {
    const xs = width > 300 ? [0.12, 0.3, 0.5, 0.7, 0.88] : [0.18, 0.5, 0.82];
    return <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height: 70 }}>
      <Svg width={width} height={20} style={{ position: 'absolute' }}><Path d={`M0 2 Q${width / 4} 16 ${width / 2} 4 Q${(width * 3) / 4} 16 ${width} 2`} stroke={wire} strokeWidth={1} fill="none" /></Svg>
      {xs.map((x, i) => <SwingingLantern key={i} i={i} left={x * width} length={6 + (i % 3) * 7} size={14} color={theme.colors.accent2} />)}
    </View>;
  }
  return null;
}
/** Décor suspendu en haut d'un écran (page de connexion). */
export function FestiveGarland() {
  const theme = useFestive(), { width } = useWindowDimensions();
  if (!theme || theme.garland === 'none') return null;
  return <View pointerEvents="none" style={{ height: theme.garland === 'lanterns' ? 54 : 38, width }}><Hanging theme={theme} width={width} wire="rgba(60,54,84,0.6)" /></View>;
}

/* ================= Scènes (fond sombre : carte mise en avant, bandeau) ================= */
type Box = { w: number; h: number };
function Twinkle({ x, y, i, size, color }: { x: number; y: number; i: number; size: number; color: string }) {
  const t = useSharedValue(0.3);
  useEffect(() => { t.value = withDelay(rand(i, 14) * 2000, withRepeat(withSequence(withTiming(1, { duration: 900 + rand(i, 16) * 600 }), withTiming(0.2, { duration: 1300 })), -1, true)); }, [t, i]);
  const st = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ scale: 0.6 + t.value * 0.5 }] }));
  return <Animated.View style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2 }, st]}><Shape d={SPARKLE_PATH} size={size} fill={color} /></Animated.View>;
}
function StarField({ box, n, gold, seed = 0 }: { box: Box; n: number; gold: string; seed?: number }) {
  return <>{Array.from({ length: n }, (_, i) => <Twinkle key={i} i={i + seed} x={rand(i + seed, 21) * box.w} y={(0.08 + rand(i + seed, 22) * 0.84) * box.h} size={6 + rand(i + seed, 23) * 7} color={i % 3 ? '#ffffff' : gold} />)}</>;
}
function Bauble({ left, length, color, i }: { left: number; length: number; color: string; i: number }) {
  const t = useSwing(1600 + i * 300, i * 150);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.value * 7}deg` }] }));
  return <Animated.View style={[{ position: 'absolute', top: 0, left: left - 11, alignItems: 'center', transformOrigin: 'top' }, st]}>
    <View style={{ width: 1, height: length, backgroundColor: 'rgba(255,255,255,0.55)' }} />
    <View style={{ width: 7, height: 4, borderRadius: 1, backgroundColor: '#d9a521' }} />
    <Svg width={22} height={22} viewBox="0 0 22 22">
      <Defs><RadialGradient id={`bb${i}`} cx="35%" cy="35%" r="70%"><Stop offset="0" stopColor="#ffffff" stopOpacity={0.9} /><Stop offset="0.35" stopColor={color} /><Stop offset="1" stopColor={color} stopOpacity={0.75} /></RadialGradient></Defs>
      <Circle cx={11} cy={11} r={10} fill={`url(#bb${i})`} />
      <Path d="M2.5 9 Q11 13 19.5 9" stroke="rgba(255,255,255,0.6)" strokeWidth={1} fill="none" />
    </Svg>
  </Animated.View>;
}
function NightSnow({ box, compact, hero }: { box: Box; compact: boolean; hero: string }) {
  return <>
    <StarField box={box} n={compact ? 8 : 10} gold="#f4c542" />
    <View style={{ position: 'absolute', right: compact ? 14 : 26, top: compact ? 10 : 22 }}><Svg width={28} height={28} viewBox="0 0 30 30"><Circle cx={15} cy={15} r={11} fill="#fff6d6" opacity={0.95} /><Circle cx={20} cy={11} r={10} fill={hero} /></Svg></View>
    {!compact && <>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0 }}><Svg width="100%" height={16} viewBox="0 0 100 16" preserveAspectRatio="none">
        <Path d="M0 0 H100 V5 Q96 9 92 6 Q88 3 84 7 Q80 12 76 7 Q72 3 67 6 Q62 9 58 5 Q54 2 50 6 Q46 10 42 6 Q38 3 33 6 Q28 10 24 6 Q20 3 16 7 Q12 11 8 6 Q4 3 0 6 Z" fill="#ffffff" opacity={0.95} />
      </Svg></View>
      <Bauble left={box.w * 0.64} length={22} color="#d9a521" i={0} />
      <Bauble left={box.w * 0.76} length={36} color="#12c6e0" i={1} />
      <Bauble left={box.w * 0.86} length={16} color="#ff8fb1" i={2} />
    </>}
  </>;
}
function FireworkSpark({ t, angle, color, radius }: { t: SharedValue<number>; angle: number; color: string; radius: number }) {
  const st = useAnimatedStyle(() => {
    const p = t.value, e = Math.min(1, p / 0.5), out = 1 - (1 - e) ** 3, fall = p > 0.35 ? (p - 0.35) * 26 : 0;
    return { opacity: p < 0.04 ? p * 25 : p > 0.78 ? 0 : p > 0.5 ? 1 - (p - 0.5) / 0.28 : 1, transform: [{ translateX: Math.cos(angle) * radius * out }, { translateY: Math.sin(angle) * radius * out + fall }, { scale: 1 - p * 0.5 }] };
  });
  return <Animated.View style={[{ position: 'absolute', left: -2, top: -2, width: 4, height: 4, borderRadius: 2, backgroundColor: color }, st]} />;
}
function Firework({ x, y, delay, colors, radius }: { x: number; y: number; delay: number; colors: string[]; radius: number }) {
  const t = useLoop(3300, delay);
  const flash = useAnimatedStyle(() => ({ opacity: t.value < 0.12 ? 1 - t.value / 0.12 : 0, transform: [{ scale: 0.4 + t.value * 4 }] }));
  return <View style={{ position: 'absolute', left: x, top: y }}>
    <Animated.View style={[{ position: 'absolute', left: -6, top: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff6d6' }, flash]} />
    {Array.from({ length: 14 }, (_, i) => <FireworkSpark key={i} t={t} angle={(i / 14) * Math.PI * 2} color={colors[i % colors.length]!} radius={radius} />)}
  </View>;
}
function Fireworks({ box, compact, theme }: { box: Box; compact: boolean; theme: Festive }) {
  const r = compact ? 22 : 40;
  return <>
    <StarField box={box} n={compact ? 6 : 9} gold={theme.colors.accent2} />
    <Firework x={box.w * 0.62} y={box.h * (compact ? 0.45 : 0.3)} delay={0} colors={theme.sparkle} radius={r} />
    <Firework x={box.w * 0.86} y={box.h * (compact ? 0.4 : 0.22)} delay={1100} colors={theme.sparkle} radius={r * 0.8} />
    {!compact && <Firework x={box.w * 0.78} y={box.h * 0.62} delay={2200} colors={theme.sparkle} radius={r * 0.9} />}
  </>;
}
function SpinningGear({ x, y, size, duration, reverse = false, fill, stroke, opacity = 1 }: { x: number; y: number; size: number; duration: number; reverse?: boolean; fill: string; stroke?: string; opacity?: number }) {
  const t = useLoop(duration);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${(reverse ? -1 : 1) * t.value * 360}deg` }] }));
  return <Animated.View style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2, opacity }, st]}>
    <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={GEAR_PATH} fill={fill} fillRule="evenodd" stroke={stroke} strokeWidth={stroke ? 0.5 : 0} /></Svg>
  </Animated.View>;
}
function Gears({ box, compact, theme }: { box: Box; compact: boolean; theme: Festive }) {
  const step = 20, cols = Math.ceil(box.w / step), rows = Math.ceil(box.h / step), big = compact ? 70 : 120;
  return <>
    <Svg width={box.w} height={box.h} style={{ position: 'absolute' }}>
      {Array.from({ length: cols }, (_, i) => <Line key={`v${i}`} x1={i * step} y1={0} x2={i * step} y2={box.h} stroke="#ffffff" strokeOpacity={0.07} strokeWidth={1} />)}
      {Array.from({ length: rows }, (_, i) => <Line key={`h${i}`} x1={0} y1={i * step} x2={box.w} y2={i * step} stroke="#ffffff" strokeOpacity={0.07} strokeWidth={1} />)}
    </Svg>
    {compact ? <>
      <SpinningGear x={box.w - 22} y={8} size={big} duration={24000} fill="none" stroke="rgba(255,255,255,0.4)" />
      <SpinningGear x={box.w - 68} y={41} size={big * 0.55} duration={13000} reverse fill={theme.colors.accent2} opacity={0.9} />
    </> : <>
      <SpinningGear x={box.w - 6} y={14} size={130} duration={26000} fill="none" stroke="rgba(255,255,255,0.3)" />
      <SpinningGear x={box.w - 44} y={96} size={50} duration={12000} reverse fill={theme.colors.accent2} opacity={0.9} />
    </>}
    {!compact && <SpinningGear x={box.w * 0.62} y={box.h + 10} size={90} duration={19000} fill="none" stroke="rgba(255,255,255,0.28)" />}
  </>;
}
function Rays({ box, compact, theme }: { box: Box; compact: boolean; theme: Festive }) {
  const t = useSwing(9000), R = Math.max(box.w, box.h) * 1.4;
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.value * 8}deg` }] }));
  const wedges = Array.from({ length: 18 }, (_, i) => { const a0 = (i / 18) * Math.PI * 2, a1 = a0 + 0.13; return `M${R} ${R} L${R + R * Math.cos(a0)} ${R + R * Math.sin(a0)} L${R + R * Math.cos(a1)} ${R + R * Math.sin(a1)} Z`; }).join(' ');
  return <>
    <Animated.View style={[{ position: 'absolute', left: box.w * 0.72 - R, top: -R + (compact ? -10 : -30), width: R * 2, height: R * 2 }, st]}>
      <Svg width={R * 2} height={R * 2}><Defs><RadialGradient id="rays-fade" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor="#ffffff" stopOpacity={0.2} /><Stop offset="0.6" stopColor="#ffffff" stopOpacity={0.05} /><Stop offset="1" stopColor="#ffffff" stopOpacity={0} /></RadialGradient></Defs><Path d={wedges} fill="url(#rays-fade)" /></Svg>
    </Animated.View>
    <View style={{ position: 'absolute', left: box.w * 0.72 - 90, top: -100 }}><Halo size={180} color="#fff8dc" opacity={0.55} id="rays-halo" /></View>
    <StarField box={box} n={compact ? 4 : 6} gold={theme.colors.accent2} seed={40} />
    <Svg width={box.w} height={compact ? 22 : 40} viewBox="0 0 400 60" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, bottom: -2 }}>
      <Ellipse cx={60} cy={56} rx={90} ry={20} fill="#ffffff" opacity={0.2} /><Ellipse cx={190} cy={62} rx={120} ry={22} fill="#ffffff" opacity={0.2} /><Ellipse cx={330} cy={54} rx={100} ry={20} fill="#ffffff" opacity={0.2} />
    </Svg>
  </>;
}
function Candle({ height, i, width = 12 }: { height: number; i: number; width?: number }) {
  const flick = useLoop(150 + i * 13), sway = useSwing(2000 + i * 230, i * 120);
  const fl = useAnimatedStyle(() => ({ transform: [{ rotate: `${sway.value * 6}deg` }, { scaleY: 0.92 + Math.abs(Math.sin(flick.value * Math.PI)) * 0.14 }] }));
  const glow = useAnimatedStyle(() => ({ opacity: 0.5 + Math.abs(Math.sin(flick.value * Math.PI)) * 0.3 }));
  return <View style={{ alignItems: 'center', justifyContent: 'flex-end' }}>
    <Animated.View style={[{ position: 'absolute', bottom: height - 14, }, glow]}><Halo size={46} color="#ffb347" opacity={0.55} id={`cg${i}`} /></Animated.View>
    <Animated.View style={[{ transformOrigin: 'bottom', marginBottom: -2 }, fl]}><FlameShape size={width * 1.4} /></Animated.View>
    <View style={{ width: 1.4, height: 4, backgroundColor: '#3b2a1e' }} />
    <View style={{ width, height, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: '#f6eedf', overflow: 'hidden' }}><View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: width * 0.35, backgroundColor: 'rgba(120,90,60,0.18)' }} /></View>
  </View>;
}
function Candles({ box, compact }: { box: Box; compact: boolean }) {
  // Carte : bougies à droite de l'heure (le bas de la carte porte le bouton) ; bandeau : posées sur le bord bas.
  const hs = compact ? [18, 26, 14] : [30, 44, 24];
  const base = compact ? box.h : Math.min(box.h * 0.5, 150);
  return <>
    <View style={{ position: 'absolute', left: box.w - (compact ? 160 : 190), top: base - (compact ? 120 : 140) }}><Halo size={compact ? 200 : 260} color="#ffbe5a" opacity={0.3} id="candles-glow" /></View>
    <View style={{ position: 'absolute', right: compact ? 14 : 24, top: base - (compact ? 40 : 76), flexDirection: 'row', alignItems: 'flex-end', gap: compact ? 9 : 12 }}>{hs.map((h, i) => <Candle key={i} i={i} height={h} width={compact ? 9 : 11} />)}</View>
  </>;
}
/** Lanterne qui flotte doucement (carte : sans fil, pour laisser l'en-tête lisible). */
function FloatingLantern({ x, y, size, color, i }: { x: number; y: number; size: number; color: string; i: number }) {
  const t = useSwing(2600 + i * 500, i * 400);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: t.value * 4 }, { rotate: `${t.value * 4}deg` }] }));
  return <Animated.View style={[{ position: 'absolute', left: x - size / 2, top: y - size * 0.75 }, st]}>
    <View style={{ position: 'absolute', left: -size * 0.5, top: -size * 0.25 }}><Halo size={size * 2} color="#ffd27a" opacity={0.45} id={`fl${i}`} /></View>
    <LanternShape size={size} color={color} />
  </Animated.View>;
}
function Lanterns({ box, compact, theme }: { box: Box; compact: boolean; theme: Festive }) {
  return <>
    <StarField box={box} n={compact ? 6 : 9} gold={theme.colors.accent2} seed={60} />
    <View style={{ position: 'absolute', right: compact ? 12 : 22, top: compact ? 8 : 52 }}><Halo size={compact ? 50 : 70} color="#fff3c4" opacity={0.35} id="lan-moon" /><View style={{ position: 'absolute', left: compact ? 11 : 15, top: compact ? 11 : 15 }}><CrescentShape size={compact ? 28 : 40} color="#fff3c4" /></View></View>
    {!compact && <>
      <SwingingLantern i={10} left={box.w * 0.575} length={4} size={15} color={theme.colors.accent2} />
      <FloatingLantern x={box.w - 100} y={Math.min(box.h * 0.42, 112)} size={20} color={theme.colors.accent2} i={0} />
      <FloatingLantern x={box.w - 44} y={Math.min(box.h * 0.5, 132)} size={15} color={theme.colors.accent2} i={1} />
    </>}
  </>;
}
function Arabesque({ box, compact, theme }: { box: Box; compact: boolean; theme: Festive }) {
  const s = compact ? 26 : 34, cols = Math.ceil(box.w / s) + 1, rows = Math.ceil(box.h / s) + 1, t = useSwing(4000);
  const st = useAnimatedStyle(() => ({ opacity: 0.75 + t.value * 0.25 }));
  return <>
    <Animated.View style={[StyleSheet.absoluteFill, st]}><Svg width={box.w} height={box.h}>
      {Array.from({ length: cols * rows }, (_, k) => { const c = k % cols, r = Math.floor(k / cols), fade = Math.max(0, (c * s) / box.w - 0.25) / 0.75; return fade > 0 ? <G key={k} transform={`translate(${c * s - s / 2 + (r % 2 ? s / 2 : 0)} ${r * s - s / 2}) scale(${s / 24})`}><Path d={STAR8_PATH} fill="none" stroke={theme.colors.accent2} strokeWidth={0.7} opacity={fade * 0.5} /></G> : null; })}
    </Svg></Animated.View>
    <StarField box={box} n={compact ? 4 : 6} gold={theme.colors.accent2} seed={80} />
    <View style={{ position: 'absolute', right: compact ? 12 : 22, top: compact ? 8 : 52 }}><Halo size={compact ? 50 : 70} color={theme.colors.accent2} opacity={0.35} id="arab-moon" /><View style={{ position: 'absolute', left: compact ? 11 : 15, top: compact ? 11 : 15 }}><CrescentShape size={compact ? 28 : 40} color={theme.colors.accent2} /></View></View>
  </>;
}
function SceneArt({ theme, box, compact }: { theme: Festive; box: Box; compact: boolean }) {
  switch (theme.scene) {
    case 'night-snow': return <NightSnow box={box} compact={compact} hero={theme.colors.hero[0]} />;
    case 'fireworks': return <Fireworks box={box} compact={compact} theme={theme} />;
    case 'gears': return <Gears box={box} compact={compact} theme={theme} />;
    case 'rays': return <Rays box={box} compact={compact} theme={theme} />;
    case 'candles': return <Candles box={box} compact={compact} />;
    case 'lanterns': return <Lanterns box={box} compact={compact} theme={theme} />;
    case 'arabesque': return <Arabesque box={box} compact={compact} theme={theme} />;
  }
}
function Scene({ theme, compact }: { theme: Festive; compact: boolean }) {
  const [box, setBox] = useState<Box | null>(null), reduced = useReducedMotion();
  const [a, b] = theme.colors.hero;
  const onLayout = (e: LayoutChangeEvent) => { const { width: w, height: h } = e.nativeEvent.layout; if (!box || Math.abs(box.w - w) > 1 || Math.abs(box.h - h) > 1) setBox({ w, h }); };
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={`fh-${compact}`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={a} /><Stop offset="1" stopColor={b} /></LinearGradient>
        <RadialGradient id={`fl-${compact}`} cx="85%" cy="0%" r="80%"><Stop offset="0" stopColor="#ffffff" stopOpacity={0.14} /><Stop offset="1" stopColor="#ffffff" stopOpacity={0} /></RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#fh-${compact})`} />
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#fl-${compact})`} />
    </Svg>
    {box && !reduced && <SceneArt theme={theme} box={box} compact={compact} />}
  </View>;
}
/** Fond de la carte mise en avant (pointage, accueil) : la scène de la fête. */
export function FestiveCardBackground() {
  const theme = useFestive();
  if (!theme) return null;
  return <Scene key={theme.id} theme={theme} compact={false} />;
}

/* ================= Bandeau de fête (accueil, comme sur le web) ================= */
export function ThemeIcon({ theme, size, color }: { theme: Festive; size: number; color: string }) {
  switch (theme.logo) {
    case 'bulbs': return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={FLAKE_PATH} stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" /></Svg>;
    case 'sparklers': return <Shape d={SPARKLE_PATH} size={size} fill={color} />;
    case 'stars12': return <Shape d={STAR5_PATH} size={size} fill={color} />;
    case 'flame': return <FlameShape size={size} />;
    case 'crescent': return <CrescentShape size={size} color={color} />;
    case 'gear': return <Shape d={GEAR_PATH} size={size} fill={color} evenOdd />;
  }
}
export function FestiveBanner() {
  const theme = useFestive(), [w, setW] = useState(0);
  if (!theme) return null;
  const hanging = theme.garland !== 'none';
  return <View accessibilityRole="text" style={{ marginHorizontal: 20, marginTop: 2, marginBottom: 6, height: theme.garland === 'lanterns' ? 92 : hanging ? 74 : 58, borderRadius: 18, overflow: 'hidden', justifyContent: 'flex-end' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
    <Scene key={theme.id} theme={theme} compact />
    {hanging && w > 0 && <Hanging theme={theme} width={w} wire="rgba(255,255,255,0.35)" height={26} />}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 13, maxWidth: '78%' }}>
      <ThemeIcon theme={theme} size={16} color={theme.colors.accent2} />
      <Text style={{ color: '#ffffff', fontSize: 14, fontWeight: '700', letterSpacing: -0.1, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 8 }} numberOfLines={2}>{theme.greeting}</Text>
    </View>
  </View>;
}

/** Message de fête en pastille (page de connexion). */
export function FestiveGreeting() {
  const theme = useFestive();
  if (!theme) return null;
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'center', backgroundColor: theme.colors.accentSoft, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 7, borderWidth: 1, borderColor: theme.colors.accent2 + '99' }}>
    <ThemeIcon theme={theme} size={14} color={theme.colors.accent2} />
    <Text style={{ color: theme.colors.accentInk, fontSize: 13, fontWeight: '700', flexShrink: 1 }} numberOfLines={2}>{theme.greeting}</Text>
  </View>;
}

/** Lueur douce derrière le logo de la page de connexion. */
export function FestiveBackdrop({ size = 340 }: { size?: number }) {
  const theme = useFestive(), t = useSwing(3200);
  const st = useAnimatedStyle(() => ({ opacity: 0.75 + t.value * 0.25, transform: [{ scale: 0.97 + t.value * 0.03 }] }));
  if (!theme) return null;
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', alignSelf: 'center', top: -size * 0.32 }, st]}><Halo size={size} color={theme.colors.accent2} opacity={0.32} id="login-glow" /></Animated.View>;
}

/* ================= Boutons principaux : liseré doré et reflet qui passe ================= */
export function FestiveShine({ radius }: { radius: number }) {
  const theme = useFestive(), reduced = useReducedMotion(), [w, setW] = useState(0), t = useSharedValue(0);
  const on = !!theme?.shine && !reduced && w > 0;
  useEffect(() => { if (on) t.value = withRepeat(withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), withDelay(3000, withTiming(1, { duration: 0 }))), -1); }, [on, t]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: -60 + t.value * (w + 120) }, { rotate: '20deg' }] }));
  if (!theme) return null;
  return <View pointerEvents="none" onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.accent2 + '8c' }]}>
    {on && <Animated.View style={[{ position: 'absolute', top: -20, bottom: -20, width: 34, backgroundColor: 'rgba(255,255,255,0.22)' }, st]} />}
  </View>;
}

/* ================= Éclat de fête (action réussie), au centre de l'élément ================= */
function Spark({ i, n, theme }: { i: number; n: number; theme: Festive }) {
  const t = useSharedValue(0);
  const angle = (i / n) * Math.PI * 2 + rand(i, 7) * 0.5, dist = 46 + rand(i, 8) * 40;
  useEffect(() => { t.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }); }, [t]);
  const style = useAnimatedStyle(() => ({ opacity: 1 - t.value, transform: [{ translateX: Math.cos(angle) * dist * t.value }, { translateY: Math.sin(angle) * dist * t.value + t.value * t.value * 24 }, { rotate: `${t.value * 300}deg` }, { scale: 1 - t.value * 0.4 }] }));
  const kind = theme.particles === 'snow' ? (i % 2 ? 'snow' : 'stars') : theme.particles === 'embers' ? 'stars' : theme.particles;
  return <Animated.View style={[{ position: 'absolute' }, style]}><Particle kind={kind} color={pick(theme, i)} size={kind === 'snow' ? 11 : kind === 'petals' ? 10 : 7} i={i + 1} /></Animated.View>;
}
export function FestiveBurst({ n = 14 }: { n?: number }) {
  const theme = useFestive(), reduced = useReducedMotion();
  useEffect(() => { if (theme) celebrate(); }, [theme]);
  if (!theme || reduced || theme.id === 'toussaint') return null; // Toussaint : fête sobre, seule la flamme s'avive
  return <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', top: '50%', left: '50%' }}>{Array.from({ length: n }, (_, i) => <Spark key={i} i={i} n={n} theme={theme} />)}</View>;
}
