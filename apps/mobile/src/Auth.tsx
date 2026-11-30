import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { User as UserSchema, type User } from '@kit-pulse/contracts';
import { api, login, onSessionExpired } from './api';
import { Button, Card, ErrorText, Input, Label, ListItem, Loading, Logo, Clock, Screen, useTheme } from './ui';

type Session = { user: User | null; ready: boolean; login: (email: string, password: string) => Promise<void>; logout: () => Promise<void>; setUser: (user: User) => void };
const Context = createContext<Session | null>(null);
export const useSession = () => { const session = useContext(Context); if (!session) throw new Error('Session indisponible'); return session; };
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null), [ready, setReady] = useState(false);
  useEffect(() => { onSessionExpired(() => setUser(null)); return () => onSessionExpired(undefined); }, []);
  useEffect(() => { api<User>('GET', '/auth/me').then((value) => setUser(UserSchema.parse(value))).catch(() => setUser(null)).finally(() => setReady(true)); }, []);
  return <Context.Provider value={{ user, ready, setUser, login: async (email, password) => setUser(UserSchema.parse(await login(email, password))), logout: async () => { await api('POST', '/auth/logout'); setUser(null); } }}>{children}</Context.Provider>;
}

export function SignIn() {
  const { login: signIn } = useSession(); const c = useTheme(), insets = useSafeAreaInsets(), passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (typeof document === 'undefined') return; const style = document.createElement('style'); style.textContent = `input:focus { outline: none; } input:-webkit-autofill, input:-webkit-autofill:focus { -webkit-box-shadow: 0 0 0 1000px ${c.surface} inset; -webkit-text-fill-color: ${c.text}; caret-color: ${c.text}; }`; document.head.appendChild(style); return () => style.remove(); }, [c.surface, c.text]);
  async function submit() { setBusy(true); setError(''); try { await signIn(email.trim(), password); } catch (e) { setError(e instanceof Error ? e.message : 'Connexion impossible'); } finally { setBusy(false); } }
  const ready = !busy && !!email && !!password;
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.surface }}>
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={{ flex: 1, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
        <ListItem index={0} style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 20 }}><Logo full height={96} /></ListItem>
        <ListItem index={1} style={{ alignItems: 'center', paddingBottom: 24 }}><Clock size={68} /></ListItem>
        <ListItem index={2} style={{ gap: 6, marginBottom: 24 }}>
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.6 }}>Bon retour</Text>
          <Text style={{ color: c.text2, fontSize: 15, lineHeight: 22 }}>Connectez-vous pour pointer et suivre votre journée au KiT Hub.</Text>
        </ListItem>
        <ListItem index={3} style={{ gap: 16 }}>
          <Input label="Adresse e-mail" icon="mail" placeholder="prenom@kit-hub.com" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
          <Input ref={passwordRef} label="Mot de passe" icon="lock" placeholder="Votre mot de passe" value={password} onChangeText={setPassword} secureTextEntry={!show} autoComplete="password" textContentType="password" returnKeyType="go"
            onKeyPress={(event) => { if (Platform.OS === 'web' && event.nativeEvent.key === 'Enter' && ready) void submit(); }} onSubmitEditing={() => { if (ready) void submit(); }}
            right={<Pressable accessibilityRole="button" accessibilityLabel={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onPress={() => setShow(!show)} hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Feather name={show ? 'eye-off' : 'eye'} size={19} color={c.muted} /></Pressable>} />
          <ErrorText text={error} />
          <View style={{ marginTop: 8 }}><Button title={busy ? 'Connexion…' : 'Se connecter'} icon={busy ? undefined : 'arrow-right'} disabled={!ready} onPress={() => void submit()} /></View>
        </ListItem>
        <View style={{ flex: 1, minHeight: 32 }} />
        <ListItem index={4} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Feather name="shield" size={14} color={c.muted} />
          <Text style={{ color: c.muted, fontSize: 12 }}>Session personnelle · KIT-Pulse par KiT Hub</Text>
        </ListItem>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}
export function ChangePassword() {
  const { setUser, logout } = useSession();
  const [current, setCurrent] = useState(''), [next, setNext] = useState(''), [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit() { if (next !== confirmation) { setError('Les mots de passe ne correspondent pas.'); return; } setBusy(true); setError(''); try { setUser(UserSchema.parse(await api<User>('POST', '/auth/change-password', { current, next }))); } catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); } finally { setBusy(false); } }
  return <Screen title="Choisir un nouveau mot de passe" subtitle="Votre mot de passe temporaire doit être remplacé"><Card><Input label="Mot de passe temporaire" secureTextEntry value={current} onChangeText={setCurrent} /><Input label="Nouveau mot de passe" secureTextEntry value={next} onChangeText={setNext} /><Label muted>{next.length < 10 ? '10 caractères minimum' : 'Longueur suffisante'}</Label><Input label="Confirmer le nouveau mot de passe" secureTextEntry value={confirmation} onChangeText={setConfirmation} /><ErrorText text={error} /><Button title={busy ? 'Enregistrement…' : 'Enregistrer mon mot de passe'} disabled={busy || next.length < 10 || !current || !confirmation} onPress={() => void submit()} /><Button title="Se déconnecter" secondary onPress={() => void logout().catch((e: Error) => setError(e.message))} /></Card></Screen>;
}
export function SessionLoading() { return <View style={{ flex: 1, justifyContent: 'center' }}><Loading /></View>; }
