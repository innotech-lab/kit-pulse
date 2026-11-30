// Mise à jour de l'app sans Play Store (EAS Update) : au démarrage et au retour dans l'app, on vérifie s'il existe
// une nouvelle version publiée avec `eas update`. Une carte « Nouvelle mise à jour » apparaît ; au toucher, l'app
// la télécharge puis redémarre toute seule sur la nouvelle version. Inactif dans Expo Go et en développement.
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Spinner } from './feedback';
import { Icon } from './icons';
import { Touch, useTheme } from './ui';

export function UpdateBanner() {
  const c = useTheme(), insets = useSafeAreaInsets();
  const [state, setState] = useState<'none' | 'ready' | 'downloading' | 'error'>('none');
  const y = useSharedValue(-160);
  const check = useCallback(async () => {
    if (__DEV__ || !Updates.isEnabled) return;
    try { const r = await Updates.checkForUpdateAsync(); if (r.isAvailable) setState((s) => (s === 'none' ? 'ready' : s)); } catch { /* hors ligne : on réessaiera */ }
  }, []);
  useEffect(() => { void check(); const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); }); return () => sub.remove(); }, [check]);
  useEffect(() => { y.value = withTiming(state === 'none' ? -160 : 0, { duration: 320, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }); }, [state, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  async function install() {
    setState('downloading');
    try { await Updates.fetchUpdateAsync(); await Updates.reloadAsync(); } // l'app redémarre sur la nouvelle version
    catch { setState('error'); }
  }
  if (state === 'none') return null;
  return <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 12, right: 12, top: insets.top + 6, alignItems: 'center', zIndex: 60, elevation: 60 }, style]}>
    <Touch label="Installer la mise à jour" disabled={state === 'downloading'} onPress={() => void install()} style={{ width: '100%', maxWidth: 480, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 22, backgroundColor: c.surface, shadowColor: '#16162a', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 14 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>{state === 'downloading' ? <Spinner color="#fff" size={22} /> : <Icon name="download" size={18} color="#fff" />}</View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontSize: 14, fontWeight: '700' }}>{state === 'downloading' ? 'Installation de la mise à jour…' : state === 'error' ? 'La mise à jour a échoué' : 'Nouvelle mise à jour disponible'}</Text>
        <Text style={{ color: c.text2, fontSize: 13 }}>{state === 'downloading' ? 'L’app va redémarrer toute seule' : state === 'error' ? 'Vérifiez la connexion et touchez pour réessayer' : 'Touchez pour l’installer'}</Text>
      </View>
      {state !== 'downloading' && <Pressable accessibilityRole="button" accessibilityLabel="Plus tard" hitSlop={10} onPress={() => setState('none')} style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sunken }}><Icon name="x" size={15} color={c.text2} /></Pressable>}
    </Touch>
  </Animated.View>;
}
