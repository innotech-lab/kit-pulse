// Barre d'onglets : icônes seules, bouton central en relief, bouton flottant facultatif (tableau de bord des RH).
// L'onglet actif repose dans une goutte de liquide violet. Au changement d'onglet, l'onglet quitté se vide, une goutte
// s'envole en décrivant une petite courbe, puis retombe sur le nouvel onglet (ou dans le bouton flottant) et le remplit.
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Icon, type IconName } from './icons';
import { Touch, useTheme } from './ui';

const R = 24, H = 64, CY = H / 2, FAB = 54, FAB_GAP = 14, DROP = 18;
const FLY = 380, DRAIN = 160;
const AnimatedPath = Animated.createAnimatedComponent(Path);
export interface Tab { key: string; icon: IconName; label: string; count?: number; center?: boolean }
/** Bouton flottant au-dessus de la barre, dans le coin bas droit (ex. tableau de bord des RH). */
export interface Floating { key: string; icon: IconName; label: string }

/** Goutte posée sur l'onglet actif (cercle qui peut s'écraser à l'impact). */
function blob(x: number, size: number, squash: number): string {
  'worklet';
  const r = R * size;
  if (r < 0.5) return '';
  const rx = r * (1 + squash), ry = r * (1 - squash);
  return `M ${x - rx} ${CY} A ${rx} ${ry} 0 1 0 ${x + rx} ${CY} A ${rx} ${ry} 0 1 0 ${x - rx} ${CY} Z`;
}

export function TabBar({ tabs, current, onSelect, bottom, floating }: { tabs: Tab[]; current: string; onSelect: (key: string) => void; bottom: number; floating?: Floating }) {
  const c = useTheme();
  const [centers, setCenters] = useState<Record<string, number>>({}), [width, setWidth] = useState(0), [outer, setOuter] = useState(0);
  const x = useSharedValue(-100), size = useSharedValue(0), squash = useSharedValue(0), fill = useSharedValue(0), hub = useSharedValue(0);
  // Vol de la goutte : départ (sx, sy) → arrivée (ex, ey), t de 0 à 1, hauteur de la courbe.
  const sx = useSharedValue(0), sy = useSharedValue(0), ex = useSharedValue(0), ey = useSharedValue(0), t = useSharedValue(1), arc = useSharedValue(30);
  const prev = useRef<string | null>(null);
  const onFloat = !!floating && current === floating.key;
  const active = tabs.find((tb) => tb.key === current);
  const barLeft = (outer - width) / 2, fabPoint = { x: outer - 20 - FAB / 2, y: -(FAB_GAP + FAB / 2) };
  const point = (key: string) => (floating && key === floating.key ? fabPoint : centers[key] !== undefined ? { x: barLeft + centers[key]!, y: CY } : null);
  const ready = width > 0 && outer > 0 && (onFloat || (!!active && centers[active.key] !== undefined));

  useEffect(() => {
    if (!ready) return;
    const rm = ReduceMotion.System, was = prev.current; prev.current = current;
    const to = point(current)!, isCenter = !!active?.center;
    // Première pose (ou rien à animer) : on place la goutte directement.
    const from = was && was !== current ? point(was) : null;
    if (!from) {
      if (onFloat) { fill.value = 1; size.value = 0; hub.value = 0; } else { x.value = to.x - barLeft; size.value = isCenter ? 0 : 1; fill.value = 0; hub.value = isCenter ? 1 : 0; }
      return;
    }
    // 1) L'endroit quitté se vide.
    const wasCenter = !!tabs.find((tb) => tb.key === was)?.center;
    if (floating && was === floating.key) fill.value = withTiming(0, { duration: DRAIN, reduceMotion: rm });
    else if (wasCenter) hub.value = withTiming(0, { duration: DRAIN, reduceMotion: rm });
    else size.value = withTiming(0, { duration: DRAIN, reduceMotion: rm });
    // 2) La goutte s'envole en courbe (plus haut si la distance est grande) puis retombe.
    sx.value = from.x; sy.value = from.y; ex.value = to.x; ey.value = to.y;
    arc.value = 22 + Math.min(40, Math.abs(to.x - from.x) * 0.16);
    t.value = 0; t.value = withDelay(DRAIN / 2, withTiming(1, { duration: FLY, easing: Easing.inOut(Easing.quad), reduceMotion: rm }));
    const land = DRAIN / 2 + FLY;
    // 3) À l'impact, la nouvelle place se remplit et la goutte s'écrase un instant.
    if (onFloat) fill.value = withDelay(land - 30, withSpring(1, { damping: 12, stiffness: 280, reduceMotion: rm }));
    else {
      x.value = withDelay(DRAIN, withTiming(to.x - barLeft, { duration: 0 }));
      if (isCenter) hub.value = withDelay(land - 30, withSpring(1, { damping: 12, stiffness: 280, reduceMotion: rm }));
      else {
        size.value = withDelay(land - 30, withSpring(1, { damping: 12, stiffness: 300, reduceMotion: rm }));
        squash.value = withDelay(land - 30, withSequence(withTiming(0.08, { duration: 70, reduceMotion: rm }), withSpring(0, { damping: 9, stiffness: 260, reduceMotion: rm })));
      }
    }
  }, [current, ready]);

  const props = useAnimatedProps(() => ({ d: x.value < -50 ? '' : blob(x.value, size.value, squash.value) }));
  const flying = useAnimatedStyle(() => {
    const k = t.value, s = Math.sin(Math.PI * k);
    const px = sx.value + (ex.value - sx.value) * k, py = sy.value + (ey.value - sy.value) * k - s * arc.value;
    // Orientation suivant la vitesse : la goutte « pointe » dans le sens du vol.
    const dx = ex.value - sx.value, dy = (ey.value - sy.value) - Math.PI * Math.cos(Math.PI * k) * arc.value;
    return { opacity: k > 0.02 && k < 0.98 ? 1 : 0, transform: [{ translateX: px - DROP / 2 }, { translateY: py - DROP / 2 }, { rotate: `${(Math.atan2(dy, dx) * 180) / Math.PI - 45}deg` }, { scale: 1 + s * 0.25 }] };
  });
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scale: fill.value }] }));
  const hubFill = useAnimatedStyle(() => ({ transform: [{ scale: hub.value }] }));
  const hubWhite = useAnimatedStyle(() => ({ opacity: Math.min(1, hub.value * 1.4) }));
  const whiteIcon = useAnimatedStyle(() => ({ opacity: Math.min(1, fill.value * 1.4) }));

  return <View pointerEvents="box-none" onLayout={(e) => setOuter(e.nativeEvent.layout.width)} style={{ position: 'absolute', left: 0, right: 0, bottom, alignItems: 'center' }}>
    {floating && <Touch label={floating.label} selected={onFloat} onPress={() => onSelect(floating.key)} style={{ position: 'absolute', right: 20, bottom: H + FAB_GAP, width: FAB, height: FAB, borderRadius: FAB / 2, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', shadowColor: '#16162a', shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 9 }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: FAB, height: FAB, borderRadius: FAB / 2, backgroundColor: c.accent }, fillStyle]} />
      <Icon name={floating.icon} size={22} color={c.accent} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute' }, whiteIcon]}><Icon name={floating.icon} size={22} color="#fff" /></Animated.View>
    </Touch>}
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: 32, height: H, paddingHorizontal: 8, width: '92%', maxWidth: 480, shadowColor: '#16162a', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 10 }}>
      {width > 0 && <Svg pointerEvents="none" width={width} height={H} style={{ position: 'absolute', left: 0, top: 0 }}><AnimatedPath animatedProps={props} fill={c.accent} /></Svg>}
      {tabs.map((tb) => {
        const selected = tb.key === current;
        return <View key={tb.key} style={{ flex: 1, alignItems: 'center' }} onLayout={(e) => { const { x: lx, width: w } = e.nativeEvent.layout; const cx = lx + w / 2; setCenters((o) => (o[tb.key] === cx ? o : { ...o, [tb.key]: cx })); }}>
          {tb.center
            ? <Touch selected={selected} label={tb.label} onPress={() => onSelect(tb.key)} style={{ width: 66, height: 66, borderRadius: 33, marginTop: -40, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', shadowColor: c.accent, shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 12 }}>
                {/* Bouton central : blanc cerclé de violet au repos, rempli par la goutte quand il est sélectionné. */}
                <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: c.surface, borderWidth: 3.5, borderColor: c.accent, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: 54, height: 54, borderRadius: 27, backgroundColor: c.accent }, hubFill]} />
                  <Icon name={tb.icon} size={25} color={c.accent} strokeWidth={2.3} />
                  <Animated.View pointerEvents="none" style={[{ position: 'absolute' }, hubWhite]}><Icon name={tb.icon} size={25} color="#fff" strokeWidth={2.5} /></Animated.View>
                </View>
              </Touch>
            : <Touch selected={selected} label={tb.label} onPress={() => onSelect(tb.key)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                <View>
                  <TabIcon icon={tb.icon} cx={centers[tb.key]} x={x} size={size} muted={c.muted} />
                  {!!tb.count && <View style={{ position: 'absolute', right: -10, top: -7, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: selected ? '#fff' : c.accent, borderWidth: 2, borderColor: selected ? c.accent : c.surface, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: selected ? c.accent : '#fff', fontSize: 9, fontWeight: '800' }}>{tb.count > 99 ? '99+' : tb.count}</Text></View>}
                </View>
              </Touch>}
        </View>;
      })}
    </View>
    {/* La goutte en vol, au-dessus de tout */}
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: DROP, height: DROP, borderRadius: DROP / 2, borderTopLeftRadius: DROP * 0.15, backgroundColor: c.accent, zIndex: 20, elevation: 20 }, flying]} />
  </View>;
}

/** Icône d'onglet : grise, et blanche seulement là où la goutte est posée (le blanc suit le remplissage). */
function TabIcon({ icon, cx, x, size, muted }: { icon: IconName; cx: number | undefined; x: { value: number }; size: { value: number }; muted: string }) {
  const white = useAnimatedStyle(() => ({ opacity: cx !== undefined && Math.abs(x.value - cx) < 2 ? Math.min(1, size.value * 1.3) : 0 }));
  return <View>
    <Icon name={icon} size={22} color={muted} strokeWidth={2.2} />
    <Animated.View pointerEvents="none" style={[{ position: 'absolute' }, white]}><Icon name={icon} size={22} color="#fff" strokeWidth={2.4} /></Animated.View>
  </View>;
}
