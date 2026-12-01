// Mise à jour de l'app sans Play Store (EAS Update) : au démarrage et au retour dans l'app, on vérifie s'il existe
// une nouvelle version publiée avec `eas update`. Une carte « Nouvelle mise à jour » apparaît ; au toucher, l'app
// la télécharge puis redémarre toute seule sur la nouvelle version. Inactif dans Expo Go et en développement.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Spinner } from './feedback';
import { Icon } from './icons';
import { Progress, Touch, useTheme } from './ui';

export function UpdateBanner() {
  const c = useTheme(), insets = useSafeAreaInsets();
  const [state, setState] = useState<'none' | 'ready' | 'downloading' | 'error'>('none');
  const y = useSharedValue(-160);
  // Progression réelle du téléchargement (0 à 1) et estimation du temps restant d'après la vitesse observée.
  const { downloadProgress } = Updates.useUpdates();
  const started = useRef(0);
  const progress = Math.max(0, Math.min(1, downloadProgress ?? 0));
  const elapsed = started.current ? (Date.now() - started.current) / 1000 : 0;
  const remaining = progress > 0.03 && progress < 1 ? Math.max(1, Math.round((elapsed * (1 - progress)) / progress)) : null;
  const eta = remaining === null ? 'Estimation du temps…' : remaining < 60 ? `environ ${remaining} s restantes` : `environ ${Math.round(remaining / 60)} min restantes`;
  const check = useCallback(async () => {
    if (__DEV__ || !Updates.isEnabled) return;
    try { const r = await Updates.checkForUpdateAsync(); if (r.isAvailable) setState((s) => (s === 'none' ? 'ready' : s)); } catch { /* hors ligne : on réessaiera */ }
  }, []);
  useEffect(() => { void check(); const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); }); return () => sub.remove(); }, [check]);
  useEffect(() => { y.value = withTiming(state === 'none' ? -160 : 0, { duration: 320, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }); }, [state, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  async function install() {
    setState('downloading'); started.current = Date.now();
    try { await Updates.fetchUpdateAsync(); await Updates.reloadAsync(); } // l'app redémarre sur la nouvelle version
    catch { setState('error'); }
  }
  if (state === 'none') return null;
  return <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 12, right: 12, top: insets.top + 6, alignItems: 'center', zIndex: 60, elevation: 60 }, style]}>
    <Touch label="Installer la mise à jour" disabled={state === 'downloading'} onPress={() => void install()} style={{ width: '100%', maxWidth: 480, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 22, backgroundColor: c.surface, shadowColor: '#16162a', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 14 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>{state === 'downloading' ? <Spinner color="#fff" size={22} /> : <Icon name="download" size={18} color="#fff" />}</View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.text, fontSize: 14, fontWeight: '700' }}>{state === 'downloading' ? 'Installation de la mise à jour…' : state === 'error' ? 'La mise à jour a échoué' : 'Nouvelle mise à jour disponible'}</Text>
        {state === 'downloading' ? <View style={{ gap: 6, marginTop: 4 }}>
          <Progress value={progress * 100} height={6} />
          <View style={{ flexDirection: 'row' }}><Text style={{ flex: 1, color: c.text2, fontSize: 12 }}>{progress >= 1 ? 'Redémarrage…' : eta}</Text><Text style={{ color: c.text, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{Math.round(progress * 100)} %</Text></View>
        </View> : <Text style={{ color: c.text2, fontSize: 13 }}>{state === 'error' ? 'Vérifiez la connexion et touchez pour réessayer' : 'Touchez pour l’installer'}</Text>}
      </View>
      {state !== 'downloading' && <Pressable accessibilityRole="button" accessibilityLabel="Plus tard" hitSlop={10} onPress={() => setState('none')} style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sunken }}><Icon name="x" size={15} color={c.text2} /></Pressable>}
    </Touch>
  </Animated.View>;
}

/** Version de l'app et date de la dernière mise à jour appliquée (bas de « Mon compte »). */
export function AppVersion() {
  const c = useTheme();
  const version = Constants.expoConfig?.version ?? '';
  const when = !Updates.isEmbeddedLaunch && Updates.createdAt ? Updates.createdAt.toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false }) : null;
  return <Text style={{ color: c.muted, fontSize: 12, textAlign: 'center', marginTop: 6 }}>Version {version}{when ? ` · mise à jour du ${when}` : __DEV__ ? ' · développement' : ' · version installée'}</Text>;
}
