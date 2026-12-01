// Enregistrement du visage, plein écran, pour l'admin (au nom d'une personne) comme pour la personne elle-même.
// 1. Consentement (case « accord écrit » pour l'admin, lettre complète pour la personne) → 2. guide animé →
// 3. scan avec détection réelle (4 photos) → 4. vérification → 5. envoi (validé direct, ou en attente RH) → confirmation.
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StatusBar, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FACE_CONSENT_ACCEPT, FACE_CONSENT_TEXT, FACE_CONSENT_TITLE, FACE_CONSENT_VERSION, type FaceStatus, type User } from '@kit-pulse/contracts';
import { api } from './api';
import { ask, FeedbackIcon } from './feedback';
import { FaceGuide } from './FaceGuide';
import { FaceScanner, type ScanStep } from './FaceScanner';
import { Icon } from './icons';
import { Button, useTheme } from './ui';

const STEPS: ScanStep[] = [
  { title: 'De face', hint: 'Regardez droit vers la caméra', target: 'front' },
  { title: 'Tournez légèrement la tête', hint: 'D’un côté, sans la pencher', target: 'side' },
  { title: 'De l’autre côté', hint: 'Toujours sans pencher la tête', target: 'other-side' },
  { title: 'De face, sans lunettes', hint: 'Retirez vos lunettes si possible', target: 'front' },
];
type Phase = 'consent' | 'guide' | 'shoot' | 'review' | 'done';

/** Lettre de consentement (lecture seule), réutilisée par l'écran « Mon visage ». */
export function ConsentLetter() {
  const c = useTheme();
  return <View style={{ gap: 12 }}>
    <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>{FACE_CONSENT_TITLE}</Text>
    {FACE_CONSENT_TEXT.map((p) => <View key={p.heading} style={{ gap: 3 }}><Text style={{ color: c.text, fontWeight: '700' }}>{p.heading}</Text><Text style={{ color: c.text2, lineHeight: 21 }}>{p.body}</Text></View>)}
    <Text style={{ color: c.muted, fontSize: 11 }}>Version {FACE_CONSENT_VERSION}</Text>
  </View>;
}

export function FaceEnroll({ person, status, onClose, onChanged, self = false }: { person: User; status: FaceStatus | null; onClose: () => void; onChanged: (s: FaceStatus | null, message: string) => void; self?: boolean }) {
  const c = useTheme(), insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<Phase>('consent'), [consent, setConsent] = useState(false), [photos, setPhotos] = useState<string[]>([]), [error, setError] = useState(''), [scanKey, setScanKey] = useState(0);

  async function save() {
    setError('');
    try {
      if (self) {
        await api('POST', '/users/me/face', { photos, consentVersion: FACE_CONSENT_VERSION });
        return () => { setPhase('done'); setTimeout(() => { onChanged(null, 'Visage envoyé, en attente de validation'); onClose(); }, 1700); };
      }
      const s = await api<FaceStatus>('POST', `/users/${person.id}/face`, { photos, consent: true });
      return () => { setPhase('done'); setTimeout(() => { onChanged(s, 'Visage enregistré'); onClose(); }, 1500); };
    } catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); return false; }
  }
  async function remove() {
    if (!(await ask('Supprimer l’empreinte ?', `L’empreinte faciale de ${person.fullName} sera supprimée.`, 'Supprimer', true))) return false;
    try { await api('DELETE', `/users/${person.id}/face`); return () => { onChanged({ enrolled: false, enrolledAt: null, enrolledBy: null, samples: 0 }, 'Empreinte supprimée'); onClose(); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Suppression impossible'); return false; }
  }

  const dark = phase === 'shoot' || phase === 'done';
  const header = <View style={{ position: 'absolute', top: insets.top + 10, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', zIndex: 5 }}>
    <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={onClose} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: dark ? 'rgba(0,0,0,0.45)' : c.sunken, alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={20} color={dark ? '#fff' : c.text} /></Pressable>
    <View style={{ flex: 1, alignItems: 'center', marginRight: 44 }}><Text style={{ color: dark ? '#fff' : c.text, fontWeight: '700', fontSize: 16 }}>{self ? 'Enregistrer mon visage' : 'Enregistrer le visage'}</Text>{!self && <Text style={{ color: dark ? 'rgba(255,255,255,0.7)' : c.muted, fontSize: 12 }}>{person.fullName}</Text>}</View>
  </View>;

  return <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
    <View style={{ flex: 1, backgroundColor: dark ? '#0d0b14' : c.bg }}>
      {/* 1. Consentement */}
      {phase === 'consent' && <ScrollView contentContainerStyle={{ paddingTop: insets.top + 70, paddingHorizontal: 20, paddingBottom: insets.bottom + 30, gap: 16 }}>
        {self ? <View style={{ backgroundColor: c.surface, borderRadius: 24, padding: 20 }}><ConsentLetter /></View>
          : <View style={{ backgroundColor: c.surface, borderRadius: 24, padding: 20, gap: 8 }}>
              <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>Avant de commencer</Text>
              {status?.enrolled && <Text style={{ color: c.text2, fontSize: 13 }}>Un visage est déjà enregistré ({status.samples} photos). Le nouvel enregistrement le remplacera.</Text>}
              <Text style={{ color: c.muted, fontSize: 13 }}>4 photos seront prises automatiquement. Seule l’empreinte du visage est conservée, pas les photos.</Text>
            </View>}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} onPress={() => setConsent(!consent)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 16, borderRadius: 18, borderWidth: 1.5, borderColor: consent ? c.accent : c.line, backgroundColor: consent ? c.accentSoft : c.surface }}>
          <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: consent ? c.accent : c.muted, backgroundColor: consent ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{consent && <Icon name="check-circle" size={15} color="#fff" />}</View>
          <Text style={{ flex: 1, color: c.text, fontSize: 14, lineHeight: 20 }}>{self ? FACE_CONSENT_ACCEPT : `J’ai recueilli l’accord écrit de ${person.fullName} pour enregistrer son visage.`}</Text>
        </Pressable>
        <Button title="Continuer" icon="arrow-right" disabled={!consent} onPress={() => setPhase('guide')} />
        {!self && status?.enrolled && <Button title="Supprimer l’empreinte" secondary feedback="delete" onPress={remove} />}
        {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
      </ScrollView>}

      {/* 2. Guide animé */}
      {phase === 'guide' && <View style={{ flex: 1, paddingTop: insets.top + 70, paddingHorizontal: 20, paddingBottom: insets.bottom + 24, justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Text style={{ color: c.text, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>Comment faire le scan</Text>
          <Text style={{ color: c.muted, textAlign: 'center' }}>Regardez l’exemple : quatre photos, la tête bien droite, juste un peu tournée.</Text>
        </View>
        <FaceGuide size={240} />
        <View style={{ gap: 10 }}>
          <View style={{ backgroundColor: c.surface, borderRadius: 18, padding: 14, gap: 6 }}>
            {['Bonne lumière, visage dégagé', 'Tête droite : ne la penchez pas', 'Tournez juste un peu, jamais de profil'].map((t) => <View key={t} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Icon name="check-circle" size={15} color={c.accent} /><Text style={{ color: c.text2 }}>{t}</Text></View>)}
          </View>
          <Button title="J’ai compris, commencer" icon="camera" onPress={() => { setPhotos([]); setScanKey((k) => k + 1); setPhase('shoot'); }} />
        </View>
      </View>}

      {/* 3. Scan avec détection */}
      {phase === 'shoot' && <FaceScanner key={scanKey} steps={STEPS} firstWidth={480} otherWidth={480} onDone={(p) => { setPhotos(p); setPhase('review'); }} />}

      {/* 4. Vérification */}
      {phase === 'review' && <ScrollView contentContainerStyle={{ paddingTop: insets.top + 70, paddingHorizontal: 20, paddingBottom: insets.bottom + 30, gap: 16 }}>
        <Text style={{ color: c.text, fontSize: 22, fontWeight: '800' }}>Vérifiez les photos</Text>
        <Text style={{ color: c.muted }}>Le visage doit être net et bien visible sur chacune.{self ? ' Elles seront vues une seule fois par les RH pour valider, puis supprimées.' : ''}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{photos.map((p, i) => <View key={i} style={{ width: '47%', flexGrow: 1, gap: 4 }}><Image source={{ uri: p }} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 16, transform: [{ scaleX: -1 }] }} /><Text style={{ color: c.muted, fontSize: 12, textAlign: 'center' }}>{STEPS[i]!.title}</Text></View>)}</View>
        {error ? <Text style={{ color: c.danger, fontWeight: '600' }}>{error}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button title="Recommencer" secondary onPress={() => { setError(''); setScanKey((k) => k + 1); setPhase('shoot'); }} /></View>
          <View style={{ flex: 1.4 }}><Button title={self ? 'Envoyer aux RH' : 'Enregistrer le visage'} feedback={self ? 'send' : 'confirm'} onPress={save} /></View>
        </View>
      </ScrollView>}

      {/* 5. Confirmation */}
      {phase === 'done' && <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 30 }}>
        <View style={{ width: 110, height: 110, borderRadius: 55, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><FeedbackIcon kind={self ? 'send' : 'confirm'} color="#fff" size={56} quick /></View>
        <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800', textAlign: 'center' }}>{self ? 'Visage envoyé' : 'Visage enregistré'}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 15, textAlign: 'center' }}>{self ? 'Les RH vont le valider. Vous serez notifié.' : `${person.fullName} peut pointer avec son visage`}</Text>
      </View>}

      {header}
    </View>
  </Modal>;
}
