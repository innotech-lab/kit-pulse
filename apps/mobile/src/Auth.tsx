import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Image, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { User as UserSchema, type User } from '@kit-pulse/contracts';
import { api, login, onSessionExpired } from './api';
import { Button, Card, ErrorText, Input, Label, Loading, Screen, Title, useTheme } from './ui';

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
  const { login: signIn } = useSession(); const c = useTheme();
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (typeof document === 'undefined') return; const style = document.createElement('style'); style.textContent = `input[aria-label="Mot de passe"]:focus { outline: none; } input[aria-label="Mot de passe"]:-webkit-autofill, input[aria-label="Mot de passe"]:-webkit-autofill:focus { -webkit-box-shadow: 0 0 0 1000px ${c.bg} inset; -webkit-text-fill-color: ${c.text}; caret-color: ${c.text}; }`; document.head.appendChild(style); return () => style.remove(); }, [c.bg, c.text]);
  async function submit() { setBusy(true); setError(''); try { await signIn(email.trim(), password); } catch (e) { setError(e instanceof Error ? e.message : 'Connexion impossible'); } finally { setBusy(false); } }
  return <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }} keyboardShouldPersistTaps="handled"><View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', gap: 16 }}><View style={{ alignSelf: 'center', width: 72, height: 72, padding: 8, borderRadius: 18, backgroundColor: '#fff', justifyContent: 'center' }}><Image source={require('../assets/kithub.png')} resizeMode="contain" style={{ width: '100%', height: '100%' }} accessibilityLabel="KiT Hub" /></View><View style={{ alignItems: 'center', gap: 4 }}><Text accessibilityRole="header" style={{ color: c.text, fontSize: 24, fontWeight: '600' }}>Connexion</Text><Text style={{ color: c.muted, fontSize: 14 }}>Pointage et suivi de l’équipe KiT Hub</Text></View><Input label="Adresse e-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" returnKeyType="next" /><View style={{ gap: 6 }}><Text style={{ color: c.text, fontWeight: '500' }}>Mot de passe</Text><View style={{ flexDirection: 'row', alignItems: 'center', borderColor: c.line, backgroundColor: c.bg, borderWidth: 1, borderRadius: 10 }}><TextInput accessibilityLabel="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry={!show} autoComplete="password" returnKeyType="go" onKeyPress={(event) => { if (Platform.OS === 'web' && event.nativeEvent.key === 'Enter' && !busy && email && password) void submit(); }} onSubmitEditing={() => { if (!busy && email && password) void submit(); }} placeholderTextColor={c.muted} style={{ flex: 1, minHeight: 48, paddingHorizontal: 12, color: c.text, backgroundColor: c.bg, borderRadius: 10 }} /><Pressable accessibilityRole="button" accessibilityLabel={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} onPress={() => setShow(!show)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={c.muted} /></Pressable></View></View><ErrorText text={error} /><Button title={busy ? 'Connexion…' : 'Se connecter'} disabled={busy || !email || !password} onPress={() => void submit()} /><Label muted>Votre session est personnelle et révocable par l’administration.</Label></View></ScrollView>;
}
export function ChangePassword() {
  const { setUser, logout } = useSession();
  const [current, setCurrent] = useState(''), [next, setNext] = useState(''), [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit() { if (next !== confirmation) { setError('Les mots de passe ne correspondent pas.'); return; } setBusy(true); setError(''); try { setUser(UserSchema.parse(await api<User>('POST', '/auth/change-password', { current, next }))); } catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); } finally { setBusy(false); } }
  return <Screen title="Choisir un nouveau mot de passe" subtitle="Votre mot de passe temporaire doit être remplacé"><Card><Input label="Mot de passe temporaire" secureTextEntry value={current} onChangeText={setCurrent} /><Input label="Nouveau mot de passe" secureTextEntry value={next} onChangeText={setNext} /><Label muted>{next.length < 10 ? '10 caractères minimum' : 'Longueur suffisante'}</Label><Input label="Confirmer le nouveau mot de passe" secureTextEntry value={confirmation} onChangeText={setConfirmation} /><ErrorText text={error} /><Button title={busy ? 'Enregistrement…' : 'Enregistrer mon mot de passe'} disabled={busy || next.length < 10 || !current || !confirmation} onPress={() => void submit()} /><Button title="Se déconnecter" secondary onPress={() => void logout().catch((e: Error) => setError(e.message))} /></Card></Screen>;
}
export function SessionLoading() { return <View style={{ flex: 1, justifyContent: 'center' }}><Loading /></View>; }
