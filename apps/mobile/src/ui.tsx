import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

const light = { bg: '#f5f8fa', surface: '#ffffff', text: '#17232c', muted: '#536673', line: '#d8e3e8', accent: '#2aaee8', onAccent: '#082432', danger: '#a3332d', soft: '#e6f6fc' };
const dark = { bg: '#10191e', surface: '#1b282f', text: '#eff7f9', muted: '#b1c2ca', line: '#354952', accent: '#2aaee8', onAccent: '#082432', danger: '#ffaaa2', soft: '#203e4b' };
type Palette = typeof light;
const Theme = createContext<Palette>(light);
export function ThemeProvider({ children }: { children: ReactNode }) { const scheme = useColorScheme(); return <Theme.Provider value={scheme === 'dark' ? dark : light}>{children}</Theme.Provider>; }
export const useTheme = () => useContext(Theme);
export function Screen({ title, subtitle, children, right, onRefresh }: { title: string; subtitle?: string; children: ReactNode; right?: ReactNode; onRefresh?: () => Promise<void> }) {
  const c = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  return <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 48, width: '100%', maxWidth: 480, alignSelf: 'center' }} keyboardShouldPersistTaps="handled" refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void onRefresh().finally(() => setRefreshing(false)); }} /> : undefined}><View style={styles.heading}><View style={{ flex: 1 }}><Text accessibilityRole="header" style={{ color: c.text, fontSize: 24, fontWeight: '600' }}>{title}</Text>{subtitle && <Text style={{ color: c.muted, fontSize: 14, marginTop: 4 }}>{subtitle}</Text>}</View>{right}</View>{children}</ScrollView>;
}
export function ListItem({ index, children, style: containerStyle }: { index: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const progress = useSharedValue(0);
  useEffect(() => { progress.value = withDelay(Math.min(index, 6) * 30, withTiming(1, { duration: 200, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }), ReduceMotion.System); }, [index, progress]);
  const style = useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ translateY: (1 - progress.value) * 8 }] }));
  return <Animated.View style={[containerStyle, style]}>{children}</Animated.View>;
}
export function Card({ children }: { children: ReactNode }) { const c = useTheme(); return <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 12, padding: 16, gap: 12 }}>{children}</View>; }
export function Label({ children, muted = false }: { children: ReactNode; muted?: boolean }) { const c = useTheme(); return <Text style={{ color: muted ? c.muted : c.text, lineHeight: 21 }}>{children}</Text>; }
export function Title({ children }: { children: ReactNode }) { const c = useTheme(); return <Text style={{ color: c.text, fontSize: 18, fontWeight: '600' }}>{children}</Text>; }
export function Input({ label, ...props }: TextInputProps & { label: string }) { const c = useTheme(); return <View style={{ gap: 6 }}><Text style={{ color: c.text, fontWeight: '500' }}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={c.muted} {...props} style={[{ minHeight: 48, borderColor: c.line, backgroundColor: c.bg, color: c.text, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 }, props.multiline && { minHeight: 140, textAlignVertical: 'top' }, props.style]} /></View>; }
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export function Button({ title, onPress, secondary = false, danger = false, disabled = false, height = 48 }: { title: string; onPress: () => void; secondary?: boolean; danger?: boolean; disabled?: boolean; height?: number }) {
  const c = useTheme(), scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <AnimatedPressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} onPressIn={() => { scale.value = withTiming(0.97, { duration: 150, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }); }} onPressOut={() => { scale.value = withTiming(1, { duration: 150, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System }); }} style={[{ minHeight: height, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: secondary ? c.surface : danger ? c.danger : c.accent, borderWidth: secondary ? 1 : 0, borderColor: c.line, opacity: disabled ? 0.45 : 1 }, animated]}><Text style={{ color: secondary ? c.text : danger ? c.surface : c.onAccent, fontWeight: '600', fontSize: 16, textAlign: 'center' }}>{title}</Text></AnimatedPressable>;
}
export function ErrorText({ text }: { text: string }) { const c = useTheme(); return text ? <Text accessibilityRole="alert" style={{ color: c.danger, lineHeight: 21 }}>{text}</Text> : null; }
export function Loading() { const c = useTheme(); return <View accessibilityRole="progressbar" accessibilityLabel="Chargement" style={{ gap: 12, paddingVertical: 8 }}>{['70%', '100%', '55%'].map((width) => <View key={width} style={{ width: width as `${number}%`, height: 12, borderRadius: 6, backgroundColor: c.line }} />)}</View>; }
const styles = StyleSheet.create({ heading: { flexDirection: 'row', alignItems: 'center', gap: 12 } });
