// Retour visuel des actions : le texte du bouton se transforme en icône animée.
// Confirmer → un V qui se trace ; refuser → une croix qui se trace ; supprimer → une poubelle dont le couvercle s'ouvre et se referme.
import { useEffect } from 'react';
import { Alert, Text, View, type TextStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';

export type Feedback = 'confirm' | 'reject' | 'delete' | 'send';
/** Durée totale de l'animation avant de rendre la main (fermer la fiche, recharger la liste). */
export const FEEDBACK_MS = 1750;
const AnimatedPath = Animated.createAnimatedComponent(Path);
const draw = (delay = 0) => withDelay(delay, withTiming(0, { duration: 520, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }));

/** Boîte de confirmation qui renvoie une promesse (oui / non). */
export function ask(title: string, message: string, confirmLabel = 'Confirmer', danger = false): Promise<boolean> {
  return new Promise((resolve) => Alert.alert(title, message, [
    { text: 'Annuler', style: 'cancel', onPress: () => resolve(false) },
    { text: confirmLabel, style: danger ? 'destructive' : 'default', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) }));
}

export function FeedbackIcon({ kind, color, size = 30 }: { kind: Feedback; color: string; size?: number }) {
  const pop = useSharedValue(0), a = useSharedValue(24), b = useSharedValue(24), lid = useSharedValue(0), fly = useSharedValue(0);
  useEffect(() => {
    pop.value = withDelay(420, withTiming(1, { duration: 380, easing: Easing.out(Easing.back(2.4)), reduceMotion: ReduceMotion.System }));
    a.value = draw(560); b.value = draw(820);
    fly.value = withDelay(460, withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 640, easing: Easing.in(Easing.cubic), reduceMotion: ReduceMotion.System })));
    lid.value = withDelay(600, withSequence(withTiming(-34, { duration: 300, reduceMotion: ReduceMotion.System }), withTiming(-34, { duration: 260 }), withTiming(0, { duration: 300, easing: Easing.in(Easing.quad), reduceMotion: ReduceMotion.System })));
  }, [a, b, lid, pop]);
  const wrap = useAnimatedStyle(() => ({ opacity: pop.value > 0.05 ? 1 : 0, transform: [{ scale: pop.value }] }));
  // Envoi : l'avion part en diagonale puis le V se trace.
  const plane = useAnimatedStyle(() => ({ opacity: 1 - fly.value, transform: [{ translateX: fly.value * size * 1.6 }, { translateY: -fly.value * size * 1.1 }, { rotate: `${-fly.value * 12}deg` }] }));
  const first = useAnimatedProps(() => ({ strokeDashoffset: a.value }));
  const second = useAnimatedProps(() => ({ strokeDashoffset: b.value }));
  // Le couvercle pivote autour de son coin gauche.
  const lidStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -size * 0.3 }, { translateY: size * 0.1 }, { rotate: `${lid.value}deg` }, { translateX: size * 0.3 }, { translateY: -size * 0.1 }] }));
  const stroke = { stroke: color, strokeWidth: 2.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return <Animated.View style={[{ width: size, height: size }, wrap]}>
    {kind === 'send' && <View style={{ width: size, height: size }}>
      <Animated.View style={[{ position: 'absolute' }, plane]}><Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M22 2L11 13 M22 2l-7 20-4-9-9-4 20-7z" {...stroke} /></Svg></Animated.View>
      <Svg width={size} height={size} viewBox="0 0 24 24" style={{ position: 'absolute' }}><AnimatedPath d="M4.5 12.5l5 5L19.5 7" {...stroke} strokeDasharray="24" animatedProps={second} /></Svg>
    </View>}
    {kind === 'confirm' && <Svg width={size} height={size} viewBox="0 0 24 24"><AnimatedPath d="M4.5 12.5l5 5L19.5 7" {...stroke} strokeDasharray="24" animatedProps={first} /></Svg>}
    {kind === 'reject' && <Svg width={size} height={size} viewBox="0 0 24 24"><AnimatedPath d="M6 6l12 12" {...stroke} strokeDasharray="24" animatedProps={first} /><AnimatedPath d="M18 6L6 18" {...stroke} strokeDasharray="24" animatedProps={second} /></Svg>}
    {kind === 'delete' && <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" style={{ position: 'absolute' }}><Path d="M6 8h12l-1 12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 8z M10 12v6 M14 12v6" {...stroke} /></Svg>
      <Animated.View style={[{ position: 'absolute', width: size, height: size }, lidStyle]}><Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M4 6h16 M9 6V4h6v2" {...stroke} /></Svg></Animated.View>
    </View>}
  </Animated.View>;
}

/** Sortie spectaculaire du texte : chaque lettre s'envole, tourne et rétrécit, en cascade. */
export function LetterBurst({ text, style }: { text: string; style: TextStyle }) {
  return <View style={{ flexDirection: 'row' }}>{[...text].map((ch, i, all) => <Letter key={i} ch={ch} i={i} n={all.length} style={style} />)}</View>;
}
function Letter({ ch, i, n, style }: { ch: string; i: number; n: number; style: TextStyle }) {
  const t = useSharedValue(0);
  // Direction pseudo-aléatoire mais stable pour chaque lettre.
  const dir = ((i * 37) % 11) / 10 - 0.5, side = i - n / 2;
  useEffect(() => { t.value = withDelay(i * 24, withTiming(1, { duration: 560, easing: Easing.in(Easing.cubic), reduceMotion: ReduceMotion.System })); }, [i, t]);
  const st = useAnimatedStyle(() => ({ opacity: 1 - t.value, transform: [{ translateY: -t.value * (18 + Math.abs(dir) * 22) }, { translateX: t.value * side * 2.2 }, { rotate: `${t.value * dir * 70}deg` }, { scale: 1 - t.value * 0.5 }] }));
  return <Animated.Text style={[style, st]}>{ch === ' ' ? ' ' : ch}</Animated.Text>;
}
