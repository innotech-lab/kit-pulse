// Design system mobile KIT-Pulse (thème clair uniquement). Couleurs du logo KiT Hub : violet (Hub) en principal,
// cyan (l'arc) en repère « maintenant » et en second ton, noir du « KiT » pour le texte. Grandes cartes arrondies.
import { describeError, siteLocalNow, type ErrorKind } from '@kit-pulse/contracts';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { FEEDBACK_MS, FeedbackIcon, LetterBurst, Spinner, type Feedback } from './feedback';
import { Image, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { Icon as Feather, type IconName } from './icons';
import { FestiveBurst, FestiveCardBackground, FestiveProvider, LogoDecor, useFestive } from './festive';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

export type { IconName } from './icons';
const palette = {
  bg: '#f3f3f7', surface: '#ffffff', sunken: '#ececf2', text: '#16161a', text2: '#55555f', muted: '#8a8a96', line: '#e6e6ee',
  accent: '#5a3fd1', accentSoft: '#eeebfb', accentInk: '#4a32b0', onAccent: '#ffffff',
  cyan: '#12c6e0', cyanSoft: '#e3f8fb',
  ok: '#1d7a4b', okSoft: '#e5f4ec', warn: '#a25f07', warnSoft: '#fcf1e0', danger: '#c0392f', dangerSoft: '#fcebea',
  scrim: 'rgba(16,14,30,0.45)',
  soft: '#eeebfb',
};
export type Palette = typeof palette;
const Theme = createContext<Palette>(palette);
/** Couleurs habituelles, ou celles de la fête du jour (Noël, Nouvel An…) quand le serveur en annonce une. */
export function ThemeProvider({ children }: { children: ReactNode }) { return <FestiveProvider><FestivePalette>{children}</FestivePalette></FestiveProvider>; }
function FestivePalette({ children }: { children: ReactNode }) {
  const f = useFestive();
  const value = useMemo<Palette>(() => !f ? palette : { ...palette, accent: f.colors.accent, accentInk: f.colors.accentInk, accentSoft: f.colors.accentSoft, soft: f.colors.accentSoft, cyan: f.colors.accent2, cyanSoft: f.colors.accent2Soft, bg: f.colors.bg }, [f]);
  return <Theme.Provider value={value}>{children}</Theme.Provider>;
}
export const useTheme = () => useContext(Theme);
export type Tone = 'accent' | 'cyan' | 'ok' | 'warn' | 'danger' | 'neutral';
export function toneColors(c: Palette, tone: Tone) {
  return tone === 'accent' ? { fg: c.accentInk, bg: c.accentSoft } : tone === 'cyan' ? { fg: '#0b7f90', bg: c.cyanSoft } : tone === 'ok' ? { fg: c.ok, bg: c.okSoft } : tone === 'warn' ? { fg: c.warn, bg: c.warnSoft } : tone === 'danger' ? { fg: c.danger, bg: c.dangerSoft } : { fg: c.text2, bg: c.sunken };
}

const ease = { duration: 220, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System };
/** Apparition douce (fondu + glissement de 10 px), décalée selon la position dans la liste. */
export function ListItem({ index, children, style }: { index: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = useSharedValue(0);
  useEffect(() => { p.value = withDelay(Math.min(index, 8) * 35, withTiming(1, ease), ReduceMotion.System); }, [index, p]);
  const animated = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 10 }] }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
/** Zone tactile avec retour « enfoncé » (scale 0.97). */
export function Touch({ onPress, children, style, disabled, label, selected }: { onPress?: () => void; children: ReactNode; style?: StyleProp<ViewStyle>; disabled?: boolean; label?: string; selected?: boolean }) {
  const s = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  const to = (v: number) => { s.value = withTiming(v, { duration: 140, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }); };
  return <AnimatedPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress} onPressIn={() => to(0.97)} onPressOut={() => to(1)} style={[style, animated, disabled && { opacity: 0.45 }]}>{children}</AnimatedPressable>;
}

/** Logo KiT Hub sur fond transparent : marque seule (arc + KiT + Hub) ou logo complet avec la signature. */
export function Logo({ height = 36, full = false }: { height?: number; full?: boolean }) {
  const width = height * (full ? 525 / 311 : 525 / 217);
  return <View style={{ height, width }}>
    <Image source={full ? require('../assets/kithub-logo.png') : require('../assets/kithub-mark.png')} accessibilityLabel="KiT Hub" resizeMode="contain" style={{ height, width }} />
    <LogoDecor height={full ? height * 0.62 : height} width={width} />
  </View>;
}

/** Écran défilant : en-tête (sur-titre, grand titre, actions) puis contenu. Tirer pour rafraîchir. */
export function Screen({ title, subtitle, eyebrow, children, right, onRefresh, onBack }: { title: string; subtitle?: string; eyebrow?: string; children: ReactNode; right?: ReactNode; onRefresh?: () => Promise<void>; onBack?: () => void }) {
  const c = useTheme(), insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  return <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 130, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
    refreshControl={onRefresh ? <RefreshControl tintColor={c.accent} colors={[c.accent]} refreshing={refreshing} onRefresh={() => { setRefreshing(true); void onRefresh().finally(() => setRefreshing(false)); }} /> : undefined}>
    {onBack && <IconButton icon="chevron-left" label="Retour" onPress={onBack} />}
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
      <View style={{ flex: 1 }}>{eyebrow && <Text style={{ color: c.muted, fontSize: 14, marginBottom: 2 }}>{eyebrow}</Text>}<Text accessibilityRole="header" style={{ color: c.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.6 }}>{title}</Text>{subtitle && <Text style={{ color: c.text2, fontSize: 14, marginTop: 4 }}>{subtitle}</Text>}</View>
      {right}
    </View>
    {children}
  </ScrollView>;
}

export function Card({ children, style, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'accent' }) {
  const c = useTheme(), festive = useFestive() && tone === 'accent';
  return <View style={[{ backgroundColor: tone === 'accent' ? c.accent : c.surface, borderRadius: 22, padding: 18, gap: 12, shadowColor: '#16162a', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2 }, festive ? { overflow: 'hidden' } : null, style]}>{festive && <FestiveCardBackground />}{children}</View>;
}
export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const c = useTheme();
  return <View style={{ gap: 10 }}><View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ flex: 1, color: c.text, fontSize: 18, fontWeight: '700' }}>{title}</Text>{action}</View>{children}</View>;
}
export function Label({ children, muted = false, style }: { children: ReactNode; muted?: boolean; style?: StyleProp<TextStyle> }) { const c = useTheme(); return <Text style={[{ color: muted ? c.muted : c.text2, fontSize: 14, lineHeight: 20 }, style]}>{children}</Text>; }
export function Title({ children }: { children: ReactNode }) { const c = useTheme(); return <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{children}</Text>; }

export function Input({ label, icon, right, ...props }: TextInputProps & { label: string; icon?: IconName; right?: ReactNode; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const c = useTheme(), [focus, setFocus] = useState(false), [reveal, setReveal] = useState(false);
  const secret = !!props.secureTextEntry;
  if (secret && !right) right = <Pressable accessibilityRole="button" accessibilityLabel={reveal ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onPress={() => setReveal(!reveal)} hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Feather name={reveal ? 'eye-off' : 'eye'} size={19} color={c.muted} /></Pressable>;
  return <View style={{ gap: 6 }}><Text style={{ color: c.text2, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    <View style={{ flexDirection: 'row', alignItems: props.multiline ? 'flex-start' : 'center', backgroundColor: c.surface, borderRadius: 16, borderWidth: 1.5, borderColor: focus ? c.accent : c.line, paddingLeft: 14, paddingRight: right ? 4 : 14 }}>
      {icon && <Feather name={icon} size={18} color={focus ? c.accent : c.muted} style={{ marginRight: 10, marginTop: props.multiline ? 14 : 0 }} />}
      <TextInput accessibilityLabel={label} placeholderTextColor={c.muted} {...props} secureTextEntry={secret && !reveal} onFocus={(e) => { setFocus(true); props.onFocus?.(e); }} onBlur={(e) => { setFocus(false); props.onBlur?.(e); }} style={[{ flex: 1, minHeight: 52, color: c.text, fontSize: 15 }, props.multiline && { minHeight: 150, paddingVertical: 12, textAlignVertical: 'top' }, props.style]} />
      {right}
    </View></View>;
}

/** Bouton pilule. Variantes : principal (violet), secondaire (contour), clair (sur fond violet), danger.
 *  Avec `feedback`, onPress peut être async : pendant l'action le bouton patiente, puis en cas de succès son texte
 *  se transforme en icône animée (V, croix, poubelle). onPress peut renvoyer `false` (annulé ou échec : pas d'animation)
 *  ou une fonction, appelée après l'animation (fermer une fiche, recharger une liste). */
export function Button({ title, onPress, secondary = false, danger = false, light = false, disabled = false, height = 54, icon, feedback, celebrate = false }: { title: string; onPress: () => unknown; secondary?: boolean; danger?: boolean; light?: boolean; disabled?: boolean; height?: number; icon?: IconName; feedback?: Feedback; celebrate?: boolean }) {
  const c = useTheme(), [phase, setPhase] = useState<'idle' | 'busy' | 'done'>('idle'), [failed, setFailed] = useState(false), live = useRef(true), text = useSharedValue(1);
  // Animation déclenchée de l'extérieur (décision prise dans une fiche, jouée sur le bouton de la carte).
  useEffect(() => { setPhase(celebrate ? 'done' : 'idle'); }, [celebrate]);
  useEffect(() => () => { live.current = false; }, []);
  const bg = light ? '#ffffff' : secondary ? c.surface : danger ? c.danger : c.accent;
  const fg = light ? c.accent : secondary ? (feedback === 'reject' || feedback === 'delete' ? c.danger : c.text) : '#ffffff';
  const textStyle = useAnimatedStyle(() => ({ opacity: text.value, transform: [{ scale: 0.85 + text.value * 0.15 }] }));
  async function press() {
    if (!feedback) { onPress(); return; }
    if (phase !== 'idle') return;
    setPhase('busy');
    try {
      const result = await onPress();
      if (result === false || !live.current) { if (live.current) setPhase('idle'); return; }
      // { failed, after } : l'action a été refusée (ex. mauvais mot de passe) → croix, puis `after`, puis le texte revient.
      const fail = typeof result === 'object' && result !== null && 'failed' in result;
      setFailed(fail); setPhase('done');
      await new Promise((r) => setTimeout(r, FEEDBACK_MS));
      const after = fail ? (result as { after?: () => void }).after : result;
      if (typeof after === 'function') (after as () => void)();
    } catch { /* l'erreur est affichée par l'écran */ }
    if (live.current) { setPhase('idle'); text.value = withTiming(1, { duration: 160, reduceMotion: ReduceMotion.System }); }
  }
  return <Touch disabled={disabled && phase === 'idle'} onPress={() => void press()} label={title} style={{ minHeight: height, borderRadius: height / 2, paddingHorizontal: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: bg, borderWidth: secondary ? 1.5 : 0, borderColor: c.line }}>
    {/* Chargement : les lettres s'envolent et l'anneau tourne ; résultat : l'anneau devient V, croix, poubelle ou avion. */}
    {phase === 'busy' && feedback ? <View style={{ alignItems: 'center', justifyContent: 'center' }}><View style={{ position: 'absolute' }}><LetterBurst text={title} style={{ color: fg, fontWeight: '700', fontSize: 15 }} /></View><Spinner color={fg} /></View> :
    phase === 'done' && feedback ? <View style={{ alignItems: 'center', justifyContent: 'center' }}>{!failed && !secondary && <FestiveBurst />}{celebrate && <View style={{ position: 'absolute' }}><LetterBurst text={title} style={{ color: fg, fontWeight: '700', fontSize: 15 }} /></View>}<FeedbackIcon kind={failed ? 'reject' : feedback} color={fg} quick={!celebrate} /></View> :
      <Animated.View style={[{ flexDirection: 'row', gap: 8, alignItems: 'center', opacity: phase === 'busy' ? 0.55 : 1 }, textStyle]}>{icon && <Feather name={icon} size={18} color={fg} />}<Text style={{ color: fg, fontWeight: '700', fontSize: 15 }}>{phase === 'busy' ? `${title}…` : title}</Text></Animated.View>}
  </Touch>;
}
export function IconButton({ icon, label, onPress, badge = 0, glass = false }: { icon: IconName; label: string; onPress: () => void; badge?: number; glass?: boolean }) {
  const c = useTheme();
  return <Touch onPress={onPress} label={label} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: glass ? 'rgba(255,255,255,0.18)' : c.surface }}>
    <Feather name={icon} size={20} color={glass ? '#fff' : c.text} />
    {badge > 0 && <View style={{ position: 'absolute', top: 5, right: 5, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: glass ? '#fff' : c.accent, borderWidth: 2, borderColor: glass ? c.accent : c.surface, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: glass ? c.accent : '#fff', fontSize: 9, fontWeight: '800' }}>{badge > 99 ? '99+' : badge}</Text></View>}
  </Touch>;
}
/** Petite étiquette de statut avec point de couleur. */
export function Pill({ text, tone = 'neutral', dot = true }: { text: string; tone?: Tone; dot?: boolean }) {
  const c = useTheme(), t = toneColors(c, tone);
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: t.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>{dot && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.fg }} />}<Text style={{ color: t.fg, fontSize: 12, fontWeight: '600' }}>{text}</Text></View>;
}
/** Filtres en pilules défilantes (« Toutes 10 », « En cours 3 »…). */
export function Chips<T extends string>({ items, value, onChange }: { items: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void }) {
  const c = useTheme();
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{items.map((it) => { const on = it.id === value; return <Touch key={it.id} selected={on} onPress={() => onChange(it.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 16, borderRadius: 21, backgroundColor: on ? c.accent : c.surface }}>
    <Text style={{ color: on ? '#fff' : c.text2, fontWeight: '600', fontSize: 14 }}>{it.label}</Text>
    {it.count !== undefined && <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#fff' : c.sunken }}><Text style={{ color: on ? c.accent : c.text2, fontSize: 12, fontWeight: '700' }}>{it.count}</Text></View>}
  </Touch>; })}</ScrollView>;
}
/** Barre de progression arrondie, remplissage animé. */
export function Progress({ value, tone = 'accent', height = 8, onDark = false }: { value: number; tone?: 'accent' | 'cyan' | 'ok'; height?: number; onDark?: boolean }) {
  const c = useTheme(), w = useSharedValue(0);
  useEffect(() => { w.value = withTiming(Math.max(0, Math.min(100, value)), { duration: 600, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }); }, [value, w]);
  const animated = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value) }} style={{ height, borderRadius: height / 2, backgroundColor: onDark ? 'rgba(255,255,255,0.22)' : c.sunken, overflow: 'hidden' }}><Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: onDark ? '#fff' : tone === 'cyan' ? c.cyan : tone === 'ok' ? c.ok : c.accent }, animated]} /></View>;
}
/** Tuile de chiffre clé. */
export function Stat({ label, value, unit, icon }: { label: string; value: string | number; unit?: string; icon?: IconName; tone?: Tone }) {
  const c = useTheme(), t = { bg: c.sunken, fg: c.text2 };
  return <View style={{ flex: 1, minWidth: 96, backgroundColor: c.surface, borderRadius: 20, padding: 14, gap: 10 }}>
    {icon && <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}><Feather name={icon} size={16} color={t.fg} /></View>}
    <View><Text style={{ color: c.text, fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{value}{unit ? <Text style={{ color: c.muted, fontSize: 13, fontWeight: '500' }}> {unit}</Text> : null}</Text><Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>{label}</Text></View>
  </View>;
}
/** Ligne de menu : icône dans une pastille, libellé, compteur, chevron. */
export function Row({ icon, title, subtitle, onPress, right, count = 0, last = false }: { icon?: IconName; title: string; subtitle?: string; onPress?: () => void; right?: ReactNode; count?: number; tone?: Tone; last?: boolean }) {
  const c = useTheme(), t = { bg: c.sunken, fg: c.text2 };
  return <Touch onPress={onPress} label={title} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderColor: c.line }}>
    {icon && <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}><Feather name={icon} size={18} color={t.fg} /></View>}
    <View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>{subtitle && <Text style={{ color: c.muted, fontSize: 13, marginTop: 2 }}>{subtitle}</Text>}</View>
    {count > 0 && <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{count}</Text></View>}
    {right ?? (onPress ? <Feather name="chevron-right" size={20} color={c.muted} /> : null)}
  </Touch>;
}
export function Segmented<T extends string>({ items, value, onChange }: { items: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  const c = useTheme();
  return <View style={{ flexDirection: 'row', backgroundColor: c.sunken, borderRadius: 16, padding: 4 }}>{items.map((it) => { const on = it.id === value; return <Pressable key={it.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(it.id)} style={{ flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.surface : 'transparent' }}><Text style={{ color: on ? c.text : c.muted, fontWeight: '600', fontSize: 14 }}>{it.label}</Text></Pressable>; })}</View>;
}
export function Empty({ icon = 'inbox', title, text }: { icon?: IconName; title: string; text?: string }) {
  const c = useTheme();
  return <View style={{ alignItems: 'center', paddingVertical: 36, gap: 10 }}><View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}><Feather name={icon} size={26} color={c.text2} /></View><Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>{title}</Text>{text && <Text style={{ color: c.muted, fontSize: 14, textAlign: 'center', maxWidth: 280 }}>{text}</Text>}</View>;
}
export function Notice({ text, tone = 'ok' }: { text: string; tone?: Tone }) {
  const c = useTheme(), t = toneColors(c, tone);
  return text ? <ListItem index={0}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.bg, borderRadius: 16, padding: 14 }}><Feather name={tone === 'danger' ? 'alert-circle' : 'check-circle'} size={18} color={t.fg} /><Text style={{ color: t.fg, flex: 1, fontWeight: '600' }}>{text}</Text></View></ListItem> : null;
}
// Fenêtre d'erreur : un titre clair, le message, et ce qu'il faut faire (au lieu d'un texte rouge).
const ERROR_ICON: Record<ErrorKind, IconName> = { network: 'alert-circle', login: 'lock', session: 'log-in', rights: 'shield', place: 'pin', punch: 'clock', input: 'file-text', conflict: 'alert-circle', server: 'alert-circle', other: 'alert-circle' };
export function ErrorText({ text }: { text: string }) {
  const c = useTheme(), [closed, setClosed] = useState<string | null>(null);
  useEffect(() => { setClosed(null); }, [text]);
  if (!text) return null;
  const v = describeError(text), soft = ['place', 'input', 'punch'].includes(v.kind) ? { fg: c.warn, bg: c.warnSoft } : ['network', 'session', 'conflict', 'other'].includes(v.kind) ? { fg: c.accent, bg: c.accentSoft } : { fg: c.danger, bg: c.dangerSoft };
  const close = () => setClosed(text);
  return <Modal visible={closed !== text} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
    <Pressable onPress={close} style={{ flex: 1, backgroundColor: 'rgba(16,12,36,0.5)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Pressable accessibilityRole="alert" onPress={() => {}} style={{ width: '100%', maxWidth: 400, backgroundColor: c.surface, borderRadius: 26, padding: 22, gap: 12, alignItems: 'center' }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: soft.bg, alignItems: 'center', justifyContent: 'center' }}><Feather name={ERROR_ICON[v.kind]} size={26} color={soft.fg} /></View>
        <Text style={{ color: c.text, fontSize: 19, fontWeight: '800', textAlign: 'center' }}>{v.title}</Text>
        <Text style={{ color: c.text, fontSize: 15, lineHeight: 21, textAlign: 'center' }}>{v.message}</Text>
        {v.hint && <Text style={{ color: c.text2, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>{v.hint}</Text>}
        {v.reference && <Text selectable style={{ color: c.muted, fontSize: 12, textAlign: 'center', fontFamily: 'monospace' }}>{v.reference}</Text>}
        <Pressable accessibilityRole="button" onPress={close} style={{ alignSelf: 'stretch', height: 50, borderRadius: 25, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
          <Text style={{ color: c.onAccent, fontSize: 16, fontWeight: '800' }}>Compris</Text>
        </Pressable>
      </Pressable>
    </Pressable>
  </Modal>;
}
/** Feuille du bas (détail, formulaire). */
export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const c = useTheme(), insets = useSafeAreaInsets();
  return <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}><View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: c.scrim }}><Pressable accessibilityLabel="Fermer" style={{ flex: 1 }} onPress={onClose} />
    <View style={{ maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
      <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.line, marginTop: 10 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8 }}><Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontSize: 20, fontWeight: '700' }}>{title}</Text><IconButton icon="x" label="Fermer" onPress={onClose} /></View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, gap: 14 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </View></View></Modal>;
}
/** Squelettes de chargement (pulsation douce). */
export function Loading({ rows = 3 }: { rows?: number }) {
  const c = useTheme(), p = useSharedValue(1);
  useEffect(() => { let on = true; const t = setInterval(() => { on = !on; p.value = withTiming(on ? 1 : 0.5, { duration: 700, reduceMotion: ReduceMotion.System }); }, 720); return () => clearInterval(t); }, [p]);
  const animated = useAnimatedStyle(() => ({ opacity: p.value }));
  return <Animated.View accessibilityRole="progressbar" accessibilityLabel="Chargement" style={[{ gap: 12 }, animated]}>{Array.from({ length: rows }, (_, i) => <View key={i} style={{ height: 76, borderRadius: 22, backgroundColor: c.surface }} />)}</Animated.View>;
}
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
export function Avatar({ name, size = 44, onDark = false, solid = false }: { name: string; size?: number; onDark?: boolean; solid?: boolean }) {
  const c = useTheme();
  // solid : même style que la cloche (rond blanc, initiales foncées).
  const bg = solid ? c.surface : onDark ? 'rgba(255,255,255,0.2)' : c.accentSoft;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: solid ? c.text : onDark ? '#fff' : c.accent, fontWeight: '700', fontSize: size * 0.34 }}>{initials(name)}</Text></View>;
}

/** Horloge 24 h : grands chiffres noirs, deux-points cyan qui battent la seconde, secondes en petit. */
export function Clock({ size = 64, showDate = true, color, align = 'center' }: { size?: number; showDate?: boolean; color?: string; align?: 'center' | 'flex-start' }) {
  const c = useTheme(), [now, setNow] = useState(() => siteLocalNow()), blink = useSharedValue(1);
  useEffect(() => { const t = setInterval(() => { setNow(siteLocalNow()); blink.value = 1; blink.value = withDelay(450, withTiming(0.25, { duration: 250, reduceMotion: ReduceMotion.System })); }, 1000); return () => clearInterval(t); }, [blink]);
  const colon = useAnimatedStyle(() => ({ opacity: blink.value }));
  const two = (n: number) => String(n).padStart(2, '0');
  const digits = { color: color ?? c.text, fontSize: size, fontWeight: '800' as const, textShadowColor: color ? 'transparent' : 'rgba(90,63,209,0.25)', textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 18, letterSpacing: -size * 0.04, fontVariant: ['tabular-nums' as const], lineHeight: size * 1.08 };
  return <View accessibilityRole="timer" accessibilityLabel={`Il est ${two(now.getHours())} heures ${two(now.getMinutes())}`} style={{ alignItems: align }}>
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      <Text style={digits}>{two(now.getHours())}</Text>
      <Animated.Text style={[digits, { color: c.cyan, marginHorizontal: size * 0.04 }, colon]}>:</Animated.Text>
      <Text style={digits}>{two(now.getMinutes())}</Text>
      <Text style={{ color: color ? 'rgba(255,255,255,0.6)' : c.muted, fontSize: size * 0.28, fontWeight: '700', fontVariant: ['tabular-nums'], marginLeft: size * 0.08, marginTop: size * 0.14 }}>{two(now.getSeconds())}</Text>
    </View>
    {showDate && <Text style={{ color: color ? 'rgba(255,255,255,0.8)' : c.text2, fontSize: 14, fontWeight: '500', textTransform: 'capitalize', marginTop: 2 }}>{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>}
  </View>;
}

/** Aura : halos violet et cyan superposés qui respirent lentement derrière un élément. */
export function Aura({ size = 260, children }: { size?: number; children: ReactNode }) {
  const c = useTheme(), t = useSharedValue(0);
  useEffect(() => { let up = true; const step = () => { up = !up; t.value = withTiming(up ? 0 : 1, { duration: 3200, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System }); }; step(); const id = setInterval(step, 3200); return () => clearInterval(id); }, [t]);
  const violet = useAnimatedStyle(() => ({ transform: [{ translateX: -size * 0.12 + t.value * 10 }, { translateY: t.value * -6 }, { scale: 0.92 + t.value * 0.1 }], opacity: 0.75 + t.value * 0.25 }));
  const cyan = useAnimatedStyle(() => ({ transform: [{ translateX: size * 0.14 - t.value * 12 }, { translateY: 6 + t.value * 4 }, { scale: 1.02 - t.value * 0.1 }], opacity: 1 - t.value * 0.3 }));
  const ring = (color: string, k: number, o: number) => ({ position: 'absolute' as const, width: size * k, height: size * k * 0.62, borderRadius: size, backgroundColor: color, opacity: o });
  return <View style={{ alignItems: 'center', justifyContent: 'center', minHeight: size * 0.62 }}>
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', alignItems: 'center', justifyContent: 'center' }, violet]}>
      <View style={ring(c.accent, 1, 0.06)} /><View style={ring(c.accent, 0.78, 0.07)} /><View style={ring(c.accent, 0.56, 0.08)} />
    </Animated.View>
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', alignItems: 'center', justifyContent: 'center' }, cyan]}>
      <View style={ring(c.cyan, 0.9, 0.06)} /><View style={ring(c.cyan, 0.66, 0.08)} /><View style={ring(c.cyan, 0.44, 0.1)} />
    </Animated.View>
    {children}
  </View>;
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const fmtLeft = (m: number) => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
/** Barre de la journée : début et fin de l'horaire, partie écoulée en violet, point cyan « maintenant ». */
export function DayBar({ start, end }: { start: string; end: string }) {
  const c = useTheme(), [now, setNow] = useState(() => siteLocalNow()), [width, setWidth] = useState(0);
  useEffect(() => { const t = setInterval(() => setNow(siteLocalNow()), 30_000); return () => clearInterval(t); }, []);
  const s = toMin(start), e = toMin(end), n = now.getHours() * 60 + now.getMinutes();
  const ratio = Math.max(0, Math.min(1, (n - s) / Math.max(1, e - s)));
  const fill = useSharedValue(0);
  useEffect(() => { fill.value = withTiming(ratio, { duration: 900, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }); }, [ratio, fill]);
  const bar = useAnimatedStyle(() => ({ width: fill.value * width }));
  const dot = useAnimatedStyle(() => ({ transform: [{ translateX: fill.value * width - 9 }] }));
  const status = n < s ? `Commence dans ${fmtLeft(s - n)}` : n >= e ? 'Journée terminée' : `En cours · ${fmtLeft(e - n)} restantes`;
  const inside = n >= s && n < e;
  return <View style={{ gap: 10, width: '100%' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: inside ? c.cyan : c.muted }} />
      <Text style={{ flex: 1, color: c.text, fontSize: 13, fontWeight: '600' }}>{status}</Text>
      <Text style={{ color: c.muted, fontSize: 12 }}>{Math.round(ratio * 100)} %</Text>
    </View>
    <View onLayout={(ev) => setWidth(ev.nativeEvent.layout.width)} style={{ height: 18, justifyContent: 'center' }}>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.sunken, overflow: 'hidden' }}><Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: c.accent }, bar]} /></View>
      {width > 0 && <Animated.View style={[{ position: 'absolute', left: 0, width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff', borderWidth: 4, borderColor: c.cyan, shadowColor: c.cyan, shadowOpacity: 0.6, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 4 }, dot]} />}
    </View>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <View><Text style={{ color: c.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{start}</Text><Text style={{ color: c.muted, fontSize: 11 }}>Début</Text></View>
      <View style={{ alignItems: 'flex-end' }}><Text style={{ color: c.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{end}</Text><Text style={{ color: c.muted, fontSize: 11 }}>Fin</Text></View>
    </View>
  </View>;
}
