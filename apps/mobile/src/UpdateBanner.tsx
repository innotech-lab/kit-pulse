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
  const y = useSharedValue(0);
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
  // Apparition : fond qui s'assombrit, carte qui monte légèrement et grossit (y : 0 → 1).
  useEffect(() => { y.value = withTiming(state === 'none' ? 0 : 1, { duration: 300, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }); }, [state, y]);
  const backdrop = useAnimatedStyle(() => ({ opacity: y.value }));
  const style = useAnimatedStyle(() => ({ opacity: y.value, transform: [{ translateY: (1 - y.value) * 24 }, { scale: 0.94 + 0.06 * y.value }] }));

  async function install() {
    setState('downloading'); started.current = Date.now();
    try { await Updates.fetchUpdateAsync(); await Updates.reloadAsync(); } // l'app redémarre sur la nouvelle version
    catch { setState('error'); }
  }
  if (state === 'none') return null;
  const busy = state === 'downloading';
  // Fenêtre au centre de l'écran, fond assombri : impossible à rater. Opacité pleine pendant tout le téléchargement.
  return <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 60, elevation: 60, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingTop: insets.top, paddingBottom: insets.bottom }}>
    <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(16,12,36,0.55)' }, backdrop]} />
    <Animated.View accessibilityViewIsModal style={[{ width: '100%', maxWidth: 400, backgroundColor: c.surface, borderRadius: 28, padding: 24, alignItems: 'center', gap: 14, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 24 }, style]}>
      <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>{busy ? <Spinner color="#fff" size={26} /> : <Icon name="download" size={24} color="#fff" />}</View>
      </View>
      <View style={{ gap: 6, alignItems: 'center' }}>
        <Text style={{ color: c.text, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>{busy ? 'Installation en cours…' : state === 'error' ? 'La mise à jour a échoué' : 'Nouvelle mise à jour'}</Text>
        <Text style={{ color: c.text2, fontSize: 14, lineHeight: 20, textAlign: 'center' }}>{busy ? 'Gardez l’app ouverte, elle redémarrera toute seule.' : state === 'error' ? 'Vérifiez votre connexion puis réessayez.' : 'Une nouvelle version de KIT-Pulse est prête. L’installation prend quelques secondes.'}</Text>
      </View>
      {busy ? <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 4 }}>
        <Progress value={progress * 100} height={8} />
        <View style={{ flexDirection: 'row' }}><Text style={{ flex: 1, color: c.text2, fontSize: 13 }}>{progress >= 1 ? 'Redémarrage…' : eta}</Text><Text style={{ color: c.text, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{Math.round(progress * 100)} %</Text></View>
      </View> : <View style={{ alignSelf: 'stretch', gap: 6, marginTop: 4 }}>
        <Touch label={state === 'error' ? 'Réessayer' : 'Installer maintenant'} onPress={() => void install()} style={{ height: 54, borderRadius: 27, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.onAccent, fontSize: 16, fontWeight: '800' }}>{state === 'error' ? 'Réessayer' : 'Installer maintenant'}</Text>
        </Touch>
        <Pressable accessibilityRole="button" onPress={() => setState('none')} style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.muted, fontSize: 14, fontWeight: '600' }}>Plus tard</Text></Pressable>
      </View>}
    </Animated.View>
  </View>;
}

/** Version de l'app et date de la dernière mise à jour appliquée (bas de « Mon compte »). */
export function AppVersion() {
  const c = useTheme();
  const version = Constants.expoConfig?.version ?? '';
  const when = !Updates.isEmbeddedLaunch && Updates.createdAt ? Updates.createdAt.toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false }) : null;
  return <Text style={{ color: c.muted, fontSize: 12, textAlign: 'center', marginTop: 6 }}>Version {version}{when ? ` · mise à jour du ${when}` : __DEV__ ? ' · développement' : ' · version installée'}</Text>;
}
