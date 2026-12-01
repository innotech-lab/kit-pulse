// « Mon visage » : état de mon enregistrement (validé, en attente, refusé, absent), lettre de consentement,
// enregistrement autonome et retrait du consentement. « Visages à valider » : décision des RH et de l'administration.
import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import type { FaceRequest, MyFaceStatus, User } from '@kit-pulse/contracts';
import { api, apiBase } from './api';
import { ask } from './feedback';
import { ConsentLetter, FaceEnroll } from './FaceEnroll';
import { Icon } from './icons';
import { Avatar, Button, Card, Empty, ErrorText, Input, ListItem, Loading, Notice, Pill, Screen, Sheet, useTheme } from './ui';

const frDay = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export function MyFace({ user }: { user: User }) {
  const c = useTheme();
  const [s, setS] = useState<MyFaceStatus | null>(null), [error, setError] = useState(''), [message, setMessage] = useState(''), [enrolling, setEnrolling] = useState(false), [letter, setLetter] = useState(false);
  const load = useCallback(async () => { try { setS(await api<MyFaceStatus>('GET', '/users/me/face')); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function withdraw() {
    if (!(await ask('Retirer mon consentement ?', 'Votre empreinte sera supprimée immédiatement. Vos arrivées resteront vérifiées par les RH, sans reconnaissance du visage.', 'Retirer', true))) return false;
    try { await api('DELETE', '/users/me/face'); return () => { setMessage('Consentement retiré, empreinte supprimée'); void load(); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); return false; }
  }
  const pending = s?.request?.status === 'PENDING', rejected = !s?.enrolled && s?.request?.status === 'REJECTED';
  const state = !s ? null : s.enrolled ? { icon: 'check-circle' as const, tone: 'ok' as const, title: 'Visage enregistré', text: `Validé le ${frDay(s.enrolledAt!)}. Il est reconnu à chaque pointage.` }
    : pending ? { icon: 'clock' as const, tone: 'warn' as const, title: 'En attente de validation', text: `Envoyé le ${frDay(s.request!.createdAt)}. Les RH vont le vérifier, vous serez notifié.` }
    : rejected ? { icon: 'alert-circle' as const, tone: 'danger' as const, title: 'Enregistrement refusé', text: s.request!.reviewNote ? `Motif : ${s.request!.reviewNote}` : 'Vous pouvez le refaire.' }
    : { icon: 'camera' as const, tone: 'accent' as const, title: 'Visage pas encore enregistré', text: 'Enregistrez-le pour que vos arrivées soient reconnues automatiquement.' };
  const tones = { ok: [c.okSoft, c.ok], warn: [c.warnSoft, c.warn], danger: [c.dangerSoft, c.danger], accent: [c.accentSoft, c.accent] } as const;

  return <Screen title="Mon visage" subtitle="Reconnaissance au pointage" onRefresh={load}>
    <ErrorText text={error} /><Notice text={message} />
    {!s || !state ? <Loading rows={2} /> : <>
      <Card style={{ alignItems: 'center', gap: 12, paddingVertical: 24 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: tones[state.tone][0], alignItems: 'center', justifyContent: 'center' }}><Icon name={state.icon} size={32} color={tones[state.tone][1]} /></View>
        <Text style={{ color: c.text, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>{state.title}</Text>
        <Text style={{ color: c.text2, textAlign: 'center', lineHeight: 20 }}>{state.text}</Text>
        {s.enrolled && s.consentVersion && <Pill text={`Consentement accepté · version ${s.consentVersion}`} dot={false} />}
      </Card>
      {!s.enrolled && !pending && <Button title={rejected ? 'Refaire l’enregistrement' : 'Enregistrer mon visage'} icon="camera" onPress={() => { setMessage(''); setEnrolling(true); }} />}
      <Button title="Lire la lettre de consentement" icon="file-text" secondary onPress={() => setLetter(true)} />
      {(s.enrolled || pending) && <Button title="Retirer mon consentement" secondary feedback="delete" onPress={withdraw} />}
    </>}
    <Sheet visible={letter} title="Lettre de consentement" onClose={() => setLetter(false)}><ConsentLetter /></Sheet>
    {enrolling && <FaceEnroll self person={user} status={null} onClose={() => setEnrolling(false)} onChanged={(_, m) => { setMessage(m); void load(); }} />}
  </Screen>;
}

export function FaceReviews({ user }: { user: User }) {
  const c = useTheme();
  const [items, setItems] = useState<FaceRequest[] | null>(null), [error, setError] = useState(''), [message, setMessage] = useState(''), [open, setOpen] = useState<FaceRequest | null>(null);
  const [rejecting, setRejecting] = useState(false), [note, setNote] = useState('');
  const load = useCallback(async () => { try { setItems(await api<FaceRequest[]>('GET', '/users/face/requests')); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function decide(r: FaceRequest, approved: boolean) {
    try { await api('POST', `/users/face/requests/${r.id}`, approved ? { status: 'APPROVED', note: null } : { status: 'REJECTED', note: note.trim() }); return () => { setOpen(null); setMessage(approved ? `Visage de ${r.fullName} validé` : `Visage de ${r.fullName} refusé`); void load(); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Décision impossible'); return false; }
  }
  async function invite() {
    try { const { invited } = await api<{ invited: number }>('POST', '/users/face/invite'); return () => setMessage(invited ? `${invited} personne${invited > 1 ? 's' : ''} invitée${invited > 1 ? 's' : ''} à enregistrer son visage` : 'Tout le monde a déjà un visage enregistré ou en attente'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Invitation impossible'); return false; }
  }
  const photo = (r: FaceRequest, n: number) => `${apiBase}/api/users/face/requests/${r.id}/photos/${n}`;

  return <Screen title="Visages à valider" subtitle="Enregistrés par les personnes elles-mêmes" onRefresh={load}>
    <Button title="Inviter les personnes sans visage" icon="send" secondary feedback="send" onPress={invite} />
    <ErrorText text={open ? '' : error} /><Notice text={message} />
    {!items ? <Loading /> : !items.length ? <Empty icon="user-check" title="Aucun visage à valider" text="Les enregistrements envoyés par l’équipe apparaîtront ici." /> :
      <Card style={{ paddingVertical: 4, gap: 0 }}>{items.map((r, i) => <ListItem key={r.id} index={i}>
        <Pressable accessibilityRole="button" onPress={() => { setError(''); setNote(''); setRejecting(false); setOpen(r); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 70, paddingVertical: 12, borderBottomWidth: i === items.length - 1 ? 0 : 1, borderColor: c.line }}>
          <Avatar name={r.fullName} size={42} />
          <View style={{ flex: 1, gap: 4 }}><Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{r.fullName}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{r.badgeId} · envoyé le {frDay(r.createdAt)}</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}><Pill text={`${r.photos} photos`} dot={false} />{r.alreadyEnrolled && <Pill text="Remplace l’actuel" tone="warn" />}</View></View>
          <Icon name="chevron-right" size={20} color={c.muted} />
        </Pressable>
      </ListItem>)}</Card>}

    <Sheet visible={!!open} title={rejecting ? 'Refuser le visage' : 'Visage à valider'} onClose={() => setOpen(null)}>{open && <>
      <View style={{ alignItems: 'center', gap: 4 }}><Text style={{ color: c.text, fontSize: 20, fontWeight: '700' }}>{open.fullName}</Text><Text style={{ color: c.muted }}>{open.badgeId} · consentement accepté le {frDay(open.createdAt)}</Text></View>
      <Text style={{ color: c.text2 }}>Vérifiez que c’est bien {open.fullName} sur les {open.photos} photos, net et bien visible. Elles seront supprimées après votre décision.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{Array.from({ length: open.photos }, (_, n) => <Image key={n} source={{ uri: photo(open, n) }} style={{ width: '48%', flexGrow: 1, aspectRatio: 3 / 4, borderRadius: 14, backgroundColor: c.sunken, transform: [{ scaleX: -1 }] }} />)}</View>
      <ErrorText text={error} />
      {open.userId === user.id ? <Text style={{ color: c.muted, textAlign: 'center' }}>Une autre personne doit valider votre propre visage.</Text> : rejecting ? <>
        <Input label="Motif du refus" placeholder="Ex. photos floues, ce n’est pas la bonne personne" multiline autoFocus value={note} onChangeText={setNote} style={{ minHeight: 90 }} />
        <Button title="Refuser le visage" danger feedback="reject" disabled={note.trim().length < 3} onPress={async () => (await ask('Refuser ce visage ?', 'La personne verra le motif et pourra le refaire.', 'Refuser', true)) ? decide(open, false) : false} />
        <Pressable accessibilityRole="button" onPress={() => setRejecting(false)} style={{ alignSelf: 'center', padding: 8 }}><Text style={{ color: c.muted, fontWeight: '600' }}>Annuler le refus</Text></Pressable>
      </> : <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button title="Refuser" secondary onPress={() => setRejecting(true)} /></View>
        <View style={{ flex: 1 }}><Button title="Valider" feedback="confirm" onPress={async () => (await ask('Valider ce visage ?', `Il servira à reconnaître ${open.fullName} au pointage.`, 'Valider')) ? decide(open, true) : false} /></View>
      </View>}
    </>}</Sheet>
  </Screen>;
}
