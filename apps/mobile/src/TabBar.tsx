// Barre d'onglets : icônes seules, bouton central en relief.
// L'onglet actif repose dans une goutte de liquide violet. Au changement d'onglet, la goutte se vide d'un côté et
// se remplit de l'autre (volume conservé, comme un sachet d'eau) ; un col de liquide les relie, s'amincit puis se
// rompt ; la nouvelle goutte arrive en dépassant un peu sa cible et tremble avant de se stabiliser.
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { ReduceMotion, useAnimatedProps, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Icon, type IconName } from './icons';
import { Touch, useTheme } from './ui';

const R = 24, H = 64, CY = H / 2;
const AnimatedPath = Animated.createAnimatedComponent(Path);
export interface Tab { key: string; icon: IconName; label: string; count?: number; center?: boolean }

/** Forme du liquide : deux gouttes (départ qui se vide, arrivée qui se remplit) reliées par un col qui s'amincit. */
function liquid(from: number, to: number, p: number, size: number, squash: number): string {
  'worklet';
  const k = Math.max(0, Math.min(1, p));
  // Volume conservé : r1² + r2² = R².
  const r1 = R * size * Math.sqrt(1 - k), r2 = R * size * Math.sqrt(k);
  const x1 = from + (to - from) * k * k * 0.35;           // la goutte de départ est légèrement aspirée
  const x2 = from + (to - from) * p;                       // p peut dépasser 1 : la goutte dépasse puis revient
  const rx = r2 * (1 + squash), ry = r2 * (1 - squash);    // tremblement : écrasement / étirement
  const circle = (x: number, a: number, b: number) => (a < 0.5 ? '' : `M ${x - a} ${CY} A ${a} ${b} 0 1 0 ${x + a} ${CY} A ${a} ${b} 0 1 0 ${x - a} ${CY} Z `);
  const d = Math.abs(x2 - x1);
  const neck = Math.min(r1, ry) * 0.9 * (1 - Math.min(1, d / (R * 5.5)));
  if (r1 < 0.5 || neck < 1.2) return circle(x1, r1, r1) + circle(x2, rx, ry);
  const s = x2 >= x1 ? 1 : -1, mx = (x1 + x2) / 2;
  // Contour : haut du départ → col → haut de l'arrivée, tour de l'arrivée, bas → col → bas du départ, tour du départ.
  return `M ${x1} ${CY - r1} Q ${mx} ${CY - neck} ${x2} ${CY - ry} A ${rx} ${ry} 0 0 ${s > 0 ? 1 : 0} ${x2} ${CY + ry} Q ${mx} ${CY + neck} ${x1} ${CY + r1} A ${r1} ${r1} 0 0 ${s > 0 ? 1 : 0} ${x1} ${CY - r1} Z`;
}

export function TabBar({ tabs, current, onSelect, bottom }: { tabs: Tab[]; current: string; onSelect: (key: string) => void; bottom: number }) {
  const c = useTheme();
  const [centers, setCenters] = useState<Record<string, number>>({}), [width, setWidth] = useState(0);
  const from = useSharedValue(-100), to = useSharedValue(-100), p = useSharedValue(1), size = useSharedValue(1), squash = useSharedValue(0);
  const active = tabs.find((t) => t.key === current);
  const target = active ? centers[active.key] : undefined;

  useEffect(() => {
    if (target === undefined) return;
    const rm = ReduceMotion.System;
    if (to.value < 0) { from.value = target; to.value = target; p.value = 1; }
    else if (target !== to.value) {
      // Le liquide repart d'où il est (même en plein trajet).
      from.value = from.value + (to.value - from.value) * Math.min(1, Math.max(0, p.value));
      to.value = target; p.value = 0;
      p.value = withSpring(1, { damping: 9, stiffness: 95, mass: 0.9, reduceMotion: rm });
      squash.value = withSequence(withTiming(0, { duration: 380 }), withTiming(0.16, { duration: 110, reduceMotion: rm }), withSpring(0, { damping: 4, stiffness: 160, reduceMotion: rm }));
    }
    // Onglet central : la goutte se résorbe sous le bouton rond.
    size.value = withTiming(active?.center ? 0 : 1, { duration: 320, reduceMotion: rm });
  }, [target, active?.center, from, to, p, size, squash]);

  const props = useAnimatedProps(() => ({ d: to.value < 0 ? '' : liquid(from.value, to.value, p.value, size.value, squash.value) }));

  return <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom, alignItems: 'center' }}>
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: 32, height: H, paddingHorizontal: 8, width: '92%', maxWidth: 480, shadowColor: '#16162a', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 10 }}>
      {width > 0 && <Svg pointerEvents="none" width={width} height={H} style={{ position: 'absolute', left: 0, top: 0 }}><AnimatedPath animatedProps={props} fill={c.accent} /></Svg>}
      {tabs.map((t) => {
        const selected = t.key === current;
        return <View key={t.key} style={{ flex: 1, alignItems: 'center' }} onLayout={(e) => { const { x, width: w } = e.nativeEvent.layout; const cx = x + w / 2; setCenters((o) => (o[t.key] === cx ? o : { ...o, [t.key]: cx })); }}>
          {t.center
            ? <Touch selected={selected} label={t.label} onPress={() => onSelect(t.key)} style={{ width: 66, height: 66, borderRadius: 33, marginTop: -40, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 6, borderColor: c.bg, shadowColor: c.accent, shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 12 }}>
                <Icon name={t.icon} size={26} color="#fff" strokeWidth={selected ? 2.6 : 2} />
              </Touch>
            : <Touch selected={selected} label={t.label} onPress={() => onSelect(t.key)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                <View>
                  <Icon name={t.icon} size={22} color={selected ? '#fff' : c.muted} strokeWidth={selected ? 2.4 : 2} />
                  {!!t.count && <View style={{ position: 'absolute', right: -10, top: -7, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: selected ? '#fff' : c.accent, borderWidth: 2, borderColor: selected ? c.accent : c.surface, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: selected ? c.accent : '#fff', fontSize: 9, fontWeight: '800' }}>{t.count > 99 ? '99+' : t.count}</Text></View>}
                </View>
              </Touch>}
        </View>;
      })}
    </View>
  </View>;
}
