// Première ouverture : on explique puis on demande d'un coup les autorisations dont l'app a besoin
// (caméra, localisation, notifications). Mémorisé : l'écran ne revient plus ensuite.
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { Camera } from 'expo-camera';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Button, Logo, useTheme } from './ui';
import { Icon, type IconName } from './icons';

const KEY = 'kitpulse.permissions.v1';
type State = 'idle' | 'granted' | 'denied';
const ITEMS: { id: 'camera' | 'location' | 'notifications'; icon: IconName; title: string; text: string }[] = [
  { id: 'camera', icon: 'camera', title: 'Caméra', text: 'Pour scanner votre visage au pointage. Seule une empreinte est gardée, jamais la photo.' },
  { id: 'location', icon: 'pin', title: 'Localisation', text: 'Pour vérifier que vous pointez bien depuis KiT Hub, seulement au moment du pointage.' },
  { id: 'notifications', icon: 'bell', title: 'Notifications', text: 'Pour être prévenu des validations, des congés, des tâches et de l’agenda.' },
];

async function ask(id: (typeof ITEMS)[number]['id']): Promise<State> {
  try {
    const r = id === 'camera' ? await Camera.requestCameraPermissionsAsync()
      : id === 'location' ? await Location.requestForegroundPermissionsAsync()
      : await Notifications.requestPermissionsAsync();
    return r.granted ? 'granted' : 'denied';
  } catch { return 'denied'; }
}

export function PermissionsGate({ children }: { children: ReactNode }) {
  const c = useTheme(), insets = useSafeAreaInsets();
  const [needed, setNeeded] = useState<boolean | null>(null), [busy, setBusy] = useState(false);
  const [states, setStates] = useState<Record<string, State>>({});
  useEffect(() => { SecureStore.getItemAsync(KEY).then((v) => setNeeded(!v)).catch(() => setNeeded(false)); }, []);
  const finish = () => { void SecureStore.setItemAsync(KEY, new Date().toISOString()).catch(() => {}); setNeeded(false); };
  async function allowAll() {
    setBusy(true);
    for (const it of ITEMS) { const s = await ask(it.id); setStates((o) => ({ ...o, [it.id]: s })); }
    setBusy(false); finish();
  }
  if (needed === null) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  if (!needed) return <>{children}</>;
  return <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }}>
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}>
      <Logo height={34} full />
      <Text style={{ color: c.text, fontSize: 26, fontWeight: '800', marginTop: 12 }}>Bienvenue sur KIT-Pulse</Text>
      <Text style={{ color: c.text2, fontSize: 15, lineHeight: 22 }}>Pour pointer depuis votre téléphone, l’app a besoin de trois autorisations. Vous pourrez les changer à tout moment dans les réglages du téléphone.</Text>
      {ITEMS.map((it) => {
        const s = states[it.id];
        return <View key={it.id} style={{ flexDirection: 'row', gap: 14, alignItems: 'center', backgroundColor: c.surface, borderRadius: 20, padding: 16 }}>
          <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft }}><Icon name={it.icon} size={22} color={c.accent} /></View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>{it.title}</Text>
            <Text style={{ color: c.text2, fontSize: 13, lineHeight: 18 }}>{it.text}</Text>
          </View>
          {s && <Icon name={s === 'granted' ? 'check-circle' : 'alert-circle'} size={22} color={s === 'granted' ? c.ok : c.muted} />}
        </View>;
      })}
    </ScrollView>
    <View style={{ paddingHorizontal: 20, gap: 10, paddingTop: 12 }}>
      <Button title={busy ? 'Autorisations…' : 'Tout autoriser'} icon="shield" disabled={busy} onPress={() => void allowAll()} />
      <Button title="Plus tard" secondary disabled={busy} onPress={finish} />
    </View>
  </View>;
}
