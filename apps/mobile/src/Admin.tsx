// Administration (compte administrateur) : mêmes fonctions que la page web.
// Comptes (créer, modifier, domaine e-mail, visage, mot de passe temporaire, activer/désactiver), appareils (détail,
// approuver, révoquer), thème de fête et jours fériés (année, ajout) et horaires (jours, heures, tolérance, règles).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, Share, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { FESTIVE_IDS, festiveTheme, serverNow, siteDay, siteFormat, siteLocalNow, type Festive, type FestiveMode, type FaceStatus, type Role, type User, type WebDevice, type WebDeviceDetail } from '@kit-pulse/contracts';
import { api } from './api';
import { Icon } from './icons';
import { FaceEnroll } from './FaceEnroll';
import { refreshFestive, ThemeIcon } from './festive';
import { ask } from './feedback';
import { Avatar, Button, Card, Chips, Empty, ErrorText, Input, ListItem, Loading, Notice, Pill, Row, Screen, Segmented, Sheet, useTheme } from './ui';

type Tab = 'accounts' | 'devices' | 'holidays' | 'schedule';
type Holiday = { date: string; label: string };
type Day = { weekday: number; startTime: string; endTime: string; graceMinutes: number };
const roles: Record<Role, string> = { ADMIN: 'Administration', HR: 'Ressources humaines', COORDINATOR: 'Coordination', MEMBER: 'Équipe' };
const weekdays = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
const when = (v: string | null) => v ? siteFormat(v, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Jamais';
const suggestLocal = (name: string) => name.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/\s+/).map((p) => p.replace(/[^a-z0-9-]/g, '')).filter(Boolean).join('.');
function temporaryPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', limit = 256 - 256 % alphabet.length;
  let out = '';
  while (out.length < 12) for (const b of Crypto.getRandomBytes(16)) { if (b < limit) out += alphabet[b % alphabet.length]; if (out.length === 12) break; }
  return out;
}

export function Admin() {
  const [tab, setTab] = useState<Tab>('accounts');
  return <Screen title="Administration" subtitle="Comptes, appareils, fêtes, jours fériés et horaires">
    <Segmented items={[{ id: 'accounts', label: 'Comptes' }, { id: 'devices', label: 'Appareils' }, { id: 'holidays', label: 'Fêtes' }, { id: 'schedule', label: 'Horaires' }]} value={tab} onChange={setTab} />
    {tab === 'accounts' ? <Accounts /> : tab === 'devices' ? <Devices /> : tab === 'holidays' ? <><FestiveSettings /><Holidays /></> : <Schedule />}
  </Screen>;
}

/* ---------------- Comptes ---------------- */
const empty = { fullName: '', email: '', role: 'MEMBER' as Role, jobTitle: '', password: '' };
function Accounts() {
  const c = useTheme();
  const [users, setUsers] = useState<User[] | null>(null), [faces, setFaces] = useState<Record<number, FaceStatus>>({});
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'active' | 'inactive'>('active');
  const [domain, setDomain] = useState(''), [domainDraft, setDomainDraft] = useState(''), [editDomain, setEditDomain] = useState(false);
  const [selected, setSelected] = useState<User | null>(null), [temporary, setTemporary] = useState(''), [faceUser, setFaceUser] = useState<User | null>(null);
  const [formOpen, setFormOpen] = useState(false), [editing, setEditing] = useState<User | null>(null), [form, setForm] = useState(empty), [external, setExternal] = useState(false), [emailEdited, setEmailEdited] = useState(false);
  const load = useCallback(async () => {
    try {
      const people = await api<User[]>('GET', '/users'); setUsers(people); setError('');
      const s = await Promise.all(people.map(async (p) => { try { return [p.id, await api<FaceStatus>('GET', `/users/${p.id}/face`)] as const; } catch { return null; } }));
      setFaces(Object.fromEntries(s.filter((x) => x !== null)));
    } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
  }, []);
  useEffect(() => { void load(); api<{ domain: string }>('GET', '/users/email-domain').then((d) => setDomain(d.domain)).catch(() => {}); }, [load]);
  async function run(action: () => Promise<unknown>, done: string, after?: () => void): Promise<false | (() => void)> { setBusy(true); setError(''); setMessage(''); try { await action(); return () => { setMessage(done); after?.(); void load(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); return false; } finally { setBusy(false); } }

  function openCreate() { setEditing(null); setForm(empty); setExternal(false); setEmailEdited(false); setError(''); setFormOpen(true); }
  function openEdit(u: User) {
    const matches = !!domain && u.email.toLowerCase().endsWith(`@${domain.toLowerCase()}`);
    setEditing(u); setExternal(!matches); setEmailEdited(true); setError('');
    setForm({ fullName: u.fullName, email: matches ? u.email.slice(0, -(domain.length + 1)) : u.email, role: u.role, jobTitle: u.jobTitle ?? '', password: '' });
    setSelected(null); setFormOpen(true);
  }
  const fullEmail = external ? form.email : `${form.email}@${domain}`;
  async function save() {
    const body = { email: fullEmail, fullName: form.fullName.trim(), role: form.role, jobTitle: form.jobTitle.trim() || null, ...(editing ? {} : { password: form.password }) };
    return run(() => api(editing ? 'PATCH' : 'POST', editing ? `/users/${editing.id}` : '/users', body), editing ? 'Compte modifié' : 'Compte créé', () => setFormOpen(false));
  }
  async function reset(u: User) {
    if (!(await ask('Réinitialiser le mot de passe ?', `Les sessions de ${u.fullName} seront fermées.`, 'Réinitialiser', true))) return;
    const password = temporaryPassword();
    const done = await run(() => api('POST', `/users/${u.id}/reset-password`, { password }), 'Mot de passe réinitialisé', () => { setSelected(null); setTemporary(password); });
    if (done) done();
  }
  async function toggle(u: User) {
    if (u.isActive && !(await ask('Désactiver le compte ?', `Le compte de ${u.fullName} sera désactivé et ses sessions fermées.`, 'Désactiver', true))) return false;
    return run(() => api('POST', `/users/${u.id}/${u.isActive ? 'deactivate' : 'activate'}`), u.isActive ? 'Compte désactivé' : 'Compte réactivé', () => setSelected(null));
  }
  const list = users?.filter((u) => u.isActive === (filter === 'active')) ?? [];
  const valid = !!form.fullName.trim() && !!form.email && (external || !!domain) && (!!editing || form.password.length >= 10);
  return <>
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1 }}><Button title="Créer un compte" icon="user-check" onPress={openCreate} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Domaine e-mail" disabled={!domain} onPress={() => { setDomainDraft(domain); setError(''); setEditDomain(true); }} style={{ height: 54, borderRadius: 27, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.line }}><Text style={{ color: c.text2, fontWeight: '700', fontSize: 13 }}>@{domain || '…'}</Text></Pressable>
    </View>
    <ErrorText text={formOpen || selected || editDomain ? '' : error} /><Notice text={message} />
    <Chips items={[{ id: 'active', label: 'Actifs', count: users?.filter((u) => u.isActive).length ?? 0 }, { id: 'inactive', label: 'Désactivés', count: users?.filter((u) => !u.isActive).length ?? 0 }]} value={filter} onChange={setFilter} />
    {!users ? <Loading /> : !list.length ? <Empty icon="users" title="Aucun compte" /> : <Card style={{ paddingVertical: 4, gap: 0 }}>{list.map((u, i) => <ListItem key={u.id} index={i}>
      <Pressable accessibilityRole="button" onPress={() => { setError(''); setSelected(u); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66, paddingVertical: 10, borderBottomWidth: i === list.length - 1 ? 0 : 1, borderColor: c.line }}>
        <Avatar name={u.fullName} size={42} />
        <View style={{ flex: 1, gap: 3 }}><Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{u.fullName}</Text><Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>{u.badgeId} · {u.email}</Text>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}><Pill text={roles[u.role]} dot={false} />{faces[u.id]?.enrolled && <Pill text="Visage" dot={false} />}</View></View>
        <Icon name="chevron-right" size={20} color={c.muted} />
      </Pressable>
    </ListItem>)}</Card>}

    <Sheet visible={!!selected} title="Compte" onClose={() => setSelected(null)}>{selected && <>
      <View style={{ alignItems: 'center', gap: 6 }}><Avatar name={selected.fullName} size={68} /><Text style={{ color: c.text, fontSize: 20, fontWeight: '700' }}>{selected.fullName}</Text><Text style={{ color: c.muted }}>{selected.email}</Text>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}><Pill text={selected.badgeId} dot={false} /><Pill text={roles[selected.role]} dot={false} /><Pill text={selected.isActive ? 'Actif' : 'Inactif'} tone={selected.isActive ? 'ok' : 'neutral'} />{faces[selected.id]?.enrolled && <Pill text="Visage enregistré" dot={false} />}</View>
        {selected.jobTitle ? <Text style={{ color: c.text2 }}>{selected.jobTitle}</Text> : null}</View>
      <ErrorText text={error} />
      <Card style={{ paddingVertical: 4, gap: 0 }}>
        <Row icon="file-text" title="Modifier" subtitle="Nom, adresse, rôle, fonction" onPress={() => openEdit(selected)} />
        <Row icon="camera" title="Visage" subtitle={faces[selected.id]?.enrolled ? `Enregistré${faces[selected.id]?.enrolledAt ? ` le ${when(faces[selected.id]!.enrolledAt)}` : ''}` : 'Pas encore enregistré'} onPress={selected.isActive ? () => { setFaceUser(selected); setSelected(null); } : undefined} />
        <Row icon="lock" title="Réinitialiser le mot de passe" subtitle="Génère un mot de passe temporaire" onPress={busy ? undefined : () => void reset(selected)} last />
      </Card>
      <Button title={selected.isActive ? 'Désactiver le compte' : 'Réactiver le compte'} secondary={selected.isActive} feedback={selected.isActive ? 'reject' : 'confirm'} onPress={() => toggle(selected)} />
    </>}</Sheet>

    <Sheet visible={formOpen} title={editing ? 'Modifier le compte' : 'Créer un compte'} onClose={() => setFormOpen(false)}>
      {editing ? <Pill text={`ID KIT-HUB ${editing.badgeId}`} tone="accent" dot={false} /> : <Text style={{ color: c.muted, fontSize: 13 }}>L’ID KIT-HUB est attribué automatiquement à l’enregistrement.</Text>}
      <Input label="Nom complet" maxLength={120} value={form.fullName} onChangeText={(fullName) => setForm((f) => ({ ...f, fullName, ...(!editing && !emailEdited && !external ? { email: suggestLocal(fullName) } : {}) }))} />
      {external
        ? <Input label="Adresse e-mail" icon="mail" autoCapitalize="none" keyboardType="email-address" value={form.email} onChangeText={(v) => setForm({ ...form, email: v.trim() })} />
        : <Input label="Identifiant e-mail" icon="mail" autoCapitalize="none" value={form.email} onChangeText={(v) => { setEmailEdited(true); setForm({ ...form, email: (v.split('@')[0] ?? '').trim() }); }}
            right={<View style={{ paddingHorizontal: 10, height: 52, justifyContent: 'center', borderLeftWidth: 1, borderColor: c.line }}><Text style={{ color: c.muted, fontWeight: '600' }}>@{domain || '…'}</Text></View>} />}
      <Pressable accessibilityRole="button" onPress={() => { setForm({ ...form, email: external ? form.email.split('@')[0] ?? '' : form.email ? `${form.email}@${domain}` : '' }); setExternal(!external); }} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}><Text style={{ color: c.accent, fontWeight: '700', fontSize: 13 }}>{external ? `Utiliser @${domain}` : 'Utiliser une autre adresse'}</Text></Pressable>
      {!!form.email && <Text style={{ color: c.muted, fontSize: 12, marginTop: -6 }}>Adresse : {fullEmail}</Text>}
      <Text style={{ color: c.text2, fontSize: 13, fontWeight: '600' }}>Rôle</Text>
      <Chips items={(Object.keys(roles) as Role[]).map((r) => ({ id: r, label: roles[r] }))} value={form.role} onChange={(role) => setForm({ ...form, role })} />
      <Input label="Fonction (facultatif)" maxLength={120} value={form.jobTitle} onChangeText={(v) => setForm({ ...form, jobTitle: v })} />
      {!editing && <>
        <Input label="Mot de passe initial (10 caractères min.)" secureTextEntry value={form.password} onChangeText={(v) => setForm({ ...form, password: v })} />
        <Pressable accessibilityRole="button" onPress={() => setForm({ ...form, password: temporaryPassword() })} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}><Text style={{ color: c.accent, fontWeight: '700', fontSize: 13 }}>Générer un mot de passe</Text></Pressable>
      </>}
      <ErrorText text={error} />
      <Button title="Enregistrer" feedback="confirm" disabled={!valid} onPress={save} />
    </Sheet>

    <Sheet visible={editDomain} title="Domaine e-mail" onClose={() => setEditDomain(false)}>
      <Text style={{ color: c.text2 }}>Domaine utilisé pour créer les adresses des comptes.</Text>
      <Input label="Domaine" autoCapitalize="none" placeholder="kit-hub.com" value={domainDraft} onChangeText={setDomainDraft} />
      <ErrorText text={error} />
      <Button title="Enregistrer" feedback="confirm" disabled={!domainDraft.trim()} onPress={() => run(async () => { const r = await api<{ domain: string }>('PUT', '/users/email-domain', { domain: domainDraft.trim() }); setDomain(r.domain); }, 'Domaine enregistré', () => setEditDomain(false))} />
    </Sheet>

    <Sheet visible={!!temporary} title="Mot de passe réinitialisé" onClose={() => setTemporary('')}>
      <Card style={{ alignItems: 'center', backgroundColor: c.accentSoft }}><Text selectable style={{ color: c.accentInk, fontSize: 26, fontWeight: '800', letterSpacing: 1, fontFamily: 'monospace' }}>{temporary}</Text></Card>
      <Text style={{ color: c.text2, textAlign: 'center' }}>À transmettre à la personne. Elle devra le changer à sa prochaine connexion.</Text>
      <Button title="Partager / copier" icon="send" onPress={() => void Share.share({ message: temporary })} />
      <Button title="Fermer" secondary onPress={() => setTemporary('')} />
    </Sheet>

    {faceUser && <FaceEnroll person={faceUser} status={faces[faceUser.id] ?? null} onClose={() => setFaceUser(null)} onChanged={(s, m) => { if (s) setFaces((o) => ({ ...o, [faceUser.id]: s })); setMessage(m); }} />}
  </>;
}

const SHOTS = [
  { label: 'De face', hint: 'Regardez droit vers la caméra' },
  { label: 'Un peu à gauche', hint: 'Tournez légèrement la tête vers la gauche' },
  { label: 'Un peu à droite', hint: 'Tournez légèrement la tête vers la droite' },
  { label: 'De face, sans lunettes', hint: 'Retirez vos lunettes si possible, regardez la caméra' },
];
/** Enregistrement du visage : consentement, 4 photos guidées, envoi ; suppression de l'empreinte. */
function FaceEnrollment({ person, status, onClose, onChanged }: { person: User; status: FaceStatus | null; onClose: () => void; onChanged: (s: FaceStatus, message: string) => void }) {
  const c = useTheme(), camera = useRef<CameraView>(null), [permission, requestPermission] = useCameraPermissions();
  const [consent, setConsent] = useState(false), [photos, setPhotos] = useState<string[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (consent && !permission?.granted) void requestPermission(); }, [consent, permission?.granted, requestPermission]);
  async function capture() {
    setBusy(true); setError(''); const tmp: string[] = [];
    try {
      const shot = await camera.current?.takePictureAsync({ quality: 0.8, shutterSound: false });
      if (!shot?.uri) throw new Error('La photo n’a pas pu être prise.');
      tmp.push(shot.uri);
      const r = await ImageManipulator.manipulateAsync(shot.uri, [{ resize: { width: 480 } }], { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      tmp.push(r.uri);
      if (!r.base64) throw new Error('La photo n’a pas pu être préparée.');
      setPhotos((p) => [...p, `data:image/jpeg;base64,${r.base64}`]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Capture impossible'); }
    finally { await Promise.allSettled(tmp.map((u) => FileSystem.deleteAsync(u, { idempotent: true }))); setBusy(false); }
  }
  async function save() { setBusy(true); setError(''); try { const s = await api<FaceStatus>('POST', `/users/${person.id}/face`, { photos, consent: true }); return () => { onChanged(s, 'Visage enregistré'); onClose(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); return false; } finally { setBusy(false); } }
  async function remove() { if (!(await ask('Supprimer l’empreinte ?', `L’empreinte faciale de ${person.fullName} sera supprimée.`, 'Supprimer', true))) return false; setBusy(true); try { await api('DELETE', `/users/${person.id}/face`); return () => { onChanged({ enrolled: false, enrolledAt: null, enrolledBy: null, samples: 0 }, 'Empreinte supprimée'); onClose(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Suppression impossible'); return false; } finally { setBusy(false); } }
  const shot = SHOTS[photos.length];
  return <Sheet visible title={`Visage · ${person.fullName}`} onClose={onClose}>
    {status?.enrolled && <Notice text={`Visage déjà enregistré (${status.samples} photos). Un nouvel enregistrement le remplacera.`} tone="neutral" />}
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: consent }} disabled={busy} onPress={() => setConsent(!consent)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: consent ? c.accent : c.line, backgroundColor: consent ? c.accentSoft : c.surface }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: consent ? c.accent : c.muted, backgroundColor: consent ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{consent && <Icon name="check-circle" size={14} color="#fff" />}</View>
      <Text style={{ flex: 1, color: c.text, fontSize: 14 }}>J’ai recueilli l’accord écrit de {person.fullName} pour enregistrer son visage.</Text>
    </Pressable>
    {consent && <>
      <View style={{ flexDirection: 'row', gap: 6 }}>{SHOTS.map((_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < photos.length ? c.accent : i === photos.length ? c.text2 : c.sunken }} />)}</View>
      {shot ? <>
        <View style={{ alignItems: 'center' }}><Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>{photos.length + 1}/4 · {shot.label}</Text><Text style={{ color: c.muted }}>{shot.hint}</Text></View>
        {permission?.granted ? <View style={{ borderRadius: 24, overflow: 'hidden', borderWidth: 3, borderColor: c.accent }}><CameraView ref={camera} facing="front" style={{ width: '100%', aspectRatio: 3 / 4 }} /></View> : <Notice text="Autorisez la caméra pour continuer." tone="warn" />}
        <Button title={busy ? 'Préparation…' : 'Prendre la photo'} icon="aperture" disabled={busy || !permission?.granted} onPress={() => void capture()} />
      </> : <>
        <View style={{ flexDirection: 'row', gap: 8 }}>{photos.map((p, i) => <Image key={i} source={{ uri: p }} style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: 12 }} />)}</View>
        <Button title="Enregistrer le visage" feedback="confirm" onPress={save} />
      </>}
      {photos.length > 0 && <Button title="Recommencer les photos" secondary disabled={busy} onPress={() => setPhotos([])} />}
    </>}
    <ErrorText text={error} />
    {status?.enrolled && <Button title="Supprimer l’empreinte" secondary feedback="delete" onPress={remove} />}
  </Sheet>;
}

/* ---------------- Appareils ---------------- */
function Devices() {
  const c = useTheme();
  const [items, setItems] = useState<WebDevice[] | null>(null), [detail, setDetail] = useState<WebDeviceDetail | null>(null);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setItems(await api<WebDevice[]>('GET', '/devices/web')); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function act(d: WebDevice, action: 'approve' | 'revoke') { if (action === 'revoke' && !(await ask('Révoquer cet appareil ?', `L’appareil ${d.label} de ${d.ownerName} sera révoqué.`, 'Révoquer', true))) return false; setBusy(true); setError(''); setMessage(''); try { await api('POST', `/devices/web/${d.id}/${action}`); return () => { setMessage(action === 'approve' ? 'Appareil approuvé' : 'Appareil révoqué'); setDetail(null); void load(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); return false; } finally { setBusy(false); } }
  async function open(id: number) { setBusy(true); try { setDetail(await api<WebDeviceDetail>('GET', `/devices/web/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } finally { setBusy(false); } }
  const tone = (s: WebDevice['status']) => s === 'APPROVED' ? 'ok' as const : s === 'PENDING' ? 'warn' as const : 'danger' as const;
  const label = (s: WebDevice['status']) => s === 'APPROVED' ? 'Approuvé' : s === 'PENDING' ? 'En attente' : 'Révoqué';
  const pending = items?.filter((d) => d.status === 'PENDING').length ?? 0;
  return <>
    <ErrorText text={detail ? '' : error} /><Notice text={message} />
    {pending > 0 && <Notice text={`${pending} appareil${pending > 1 ? 's' : ''} en attente d’approbation`} tone="warn" />}
    {!items ? <Loading /> : !items.length ? <Empty icon="monitor" title="Aucun appareil enregistré" /> : items.map((d, i) => <ListItem key={d.id} index={i}><Card style={{ gap: 12 }}>
      <Pressable accessibilityRole="button" onPress={() => void open(d.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}><Icon name="monitor" size={18} color={c.text2} /></View>
        <View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }}>{d.label}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{d.ownerName} · {when(d.lastSeenAt)}</Text></View>
        <Pill text={label(d.status)} tone={tone(d.status)} />
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {d.status !== 'APPROVED' && <View style={{ flex: 1 }}><Button title="Approuver" height={44} feedback="confirm" onPress={() => act(d, 'approve')} /></View>}
        {d.status !== 'REVOKED' && <View style={{ flex: 1 }}><Button title="Révoquer" height={44} secondary feedback="reject" onPress={() => act(d, 'revoke')} /></View>}
      </View>
    </Card></ListItem>)}
    <Sheet visible={!!detail} title={detail?.label ?? 'Appareil'} onClose={() => setDetail(null)}>{detail && <>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><Pill text={label(detail.status)} tone={tone(detail.status)} /><Pill text={`Propriétaire : ${detail.ownerName}`} dot={false} /></View>
      <Text style={{ color: c.text2 }}>Dernière utilisation : {when(detail.lastSeenAt)}</Text>
      <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>Utilisé par</Text>
      {!detail.usedBy.length ? <Empty icon="users" title="Aucun pointage enregistré" /> : <Card style={{ paddingVertical: 4, gap: 0 }}>{detail.usedBy.map((u, i) => <Row key={u.userId} icon="user-check" title={u.fullName} subtitle={`${u.punches} pointage${u.punches > 1 ? 's' : ''} · dernière fois ${when(u.lastAt)}`} last={i === detail.usedBy.length - 1} />)}</Card>}
      <ErrorText text={error} />
    </>}</Sheet>
  </>;
}

/* ---------------- Jours fériés ---------------- */
/* ---------------- Thème de fête ---------------- */
const FESTIVE_LABELS: Record<FestiveMode, string> = { auto: 'Automatique', off: 'Désactivé', noel: 'Noël', 'nouvel-an': 'Jour de l’an', travail: 'Fête du Travail', assomption: 'Assomption', toussaint: 'Toussaint', 'aid-fitr': 'Aïd el-Fitr', 'aid-adha': 'Aïd el-Adha' };
const FESTIVE_DATES: Partial<Record<FestiveMode, string>> = { auto: 'Selon le calendrier', off: 'Aucun thème', noel: '20–26 déc.', 'nouvel-an': '30 déc.–2 janv.', travail: '30 avr.–1er mai', assomption: '14–15 août', toussaint: '31 oct.–2 nov.', 'aid-fitr': 'Calcul lunaire', 'aid-adha': 'Calcul lunaire' };
/** Thème de fête : automatique (selon les dates), désactivé, ou une fête affichée tout de suite pour tout le monde (aperçu). */
function FestiveSettings() {
  const c = useTheme(), today = siteDay(serverNow());
  const [mode, setMode] = useState<FestiveMode | null>(null), [active, setActive] = useState<Festive | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { api<{ mode: FestiveMode; theme: Festive | null }>('GET', '/attendance/festive').then((r) => { setMode(r.mode); setActive(r.theme); }).catch((e: Error) => setError(e.message)); }, []);
  async function choose(next: FestiveMode) {
    if (busy || next === mode) return;
    const what = next === 'auto' ? 'Les thèmes s’afficheront seuls aux dates des fêtes, pour tout le monde (web et app).' : next === 'off' ? 'Plus aucun thème de fête, même aux dates des fêtes, pour tout le monde.' : `Le thème « ${FESTIVE_LABELS[next]} » s’affiche tout de suite pour tout le monde (web et app), jusqu’à ce que vous changiez ce réglage.`;
    if (!(await ask(FESTIVE_LABELS[next], what, 'Appliquer'))) return;
    setBusy(true); setError('');
    try { const r = await api<{ mode: FestiveMode; theme: Festive | null }>('PUT', '/attendance/festive', { mode: next }); setMode(r.mode); setActive(r.theme); refreshFestive(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); }
    finally { setBusy(false); }
  }
  const Tile = ({ m }: { m: FestiveMode }) => {
    const theme = m === 'auto' || m === 'off' ? null : festiveTheme(m, today), on = mode === m;
    return <Pressable accessibilityRole="radio" accessibilityState={{ selected: on, disabled: busy }} accessibilityLabel={FESTIVE_LABELS[m]} disabled={busy || mode === null} onPress={() => void choose(m)}
      style={{ width: '48.5%', borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: on ? c.accent : c.line, backgroundColor: c.surface }}>
      <View style={{ height: 46, backgroundColor: theme ? theme.colors.hero[0] : c.sunken, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
        {theme ? <><View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '45%', backgroundColor: theme.colors.hero[1], opacity: 0.7 }} /><ThemeIcon theme={theme} size={20} color={theme.colors.accent2} /></> : <Icon name={m === 'auto' ? 'calendar' : 'x'} size={18} color={c.text2} />}
      </View>
      <View style={{ paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>{FESTIVE_LABELS[m]}</Text><Text style={{ color: c.muted, fontSize: 11 }} numberOfLines={1}>{FESTIVE_DATES[m]}</Text></View>
        {on && <Icon name="check-circle" size={18} color={c.accent} />}
      </View>
    </Pressable>;
  };
  return <Card style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ color: c.text, fontWeight: '700', fontSize: 16, flex: 1 }}>Thème de fête</Text>{mode !== null && <Pill text={active ? `Actif : ${active.name}` : 'Aucun en ce moment'} tone={active ? 'accent' : 'neutral'} />}</View>
    <Text style={{ color: c.text2, fontSize: 13, lineHeight: 19 }}>En automatique, chaque fête s’affiche à ses dates. Pour l’Aïd, un jour férié « Aïd » enregistré ci-dessous prime sur le calcul lunaire. Choisir une fête l’affiche tout de suite pour tout le monde.</Text>
    <ErrorText text={error} />
    {mode === null && !error ? <Loading rows={2} /> : <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }}>{(['auto', 'off', ...FESTIVE_IDS] as FestiveMode[]).map((m) => <Tile key={m} m={m} />)}</View>}
  </Card>;
}

function Holidays() {
  const c = useTheme(), now = siteLocalNow().getFullYear(), years = [String(now), String(now + 1)];
  const [year, setYear] = useState(years[0]!), [items, setItems] = useState<Holiday[] | null>(null);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [adding, setAdding] = useState(false), [busy, setBusy] = useState(false);
  const [date, setDate] = useState(''), [label, setLabel] = useState('');
  const load = useCallback(async (y: string) => { setItems(null); try { setItems(await api<Holiday[]>('GET', `/attendance/holidays?from=${y}-01-01&to=${y}-12-31`)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }, []);
  useEffect(() => { void load(year); }, [load, year]);
  async function add() {
    setBusy(true); setError(''); setMessage('');
    try { await api('POST', '/attendance/holidays', { date, label: label.trim() }); const y = date.slice(0, 4); return () => { setAdding(false); setMessage('Jour férié enregistré'); setDate(''); setLabel(''); if (years.includes(y) && y !== year) setYear(y); else void load(year); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); return false; } finally { setBusy(false); }
  }
  return <>
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <View style={{ flex: 1 }}><Segmented items={years.map((y) => ({ id: y, label: y }))} value={year} onChange={setYear} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Ajouter un jour férié" onPress={() => { setError(''); setAdding(true); }} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 24, fontWeight: '600', marginTop: -2 }}>+</Text></Pressable>
    </View>
    <ErrorText text={adding ? '' : error} /><Notice text={message} />
    {!items ? <Loading /> : !items.length ? <Empty icon="calendar" title="Aucun jour férié pour cette année" /> : <Card style={{ paddingVertical: 4, gap: 0 }}>
      <Text style={{ color: c.muted, fontSize: 12, paddingTop: 10 }}>{items.length} jours</Text>
      {items.map((h, i) => { const d = new Date(`${h.date}T12:00:00`), est = h.label.toLocaleLowerCase('fr').includes('estimée'), weekend = d.getDay() === 0 || d.getDay() === 6; return <ListItem key={h.date} index={i}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, borderBottomWidth: i === items.length - 1 ? 0 : 1, borderColor: c.line }}>
        <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>{d.getDate()}</Text><Text style={{ color: c.text2, fontSize: 10, fontWeight: '700', textTransform: 'uppercase' }}>{d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '')}</Text></View>
        <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '600' }}>{h.label.replace(' (date estimée)', '').replace(', date estimée)', ')')}</Text><Text style={{ color: c.muted, fontSize: 12, textTransform: 'capitalize' }}>{d.toLocaleDateString('fr-FR', { weekday: 'long' })}{weekend ? ' · week-end' : ''}</Text></View>
        {est && <Pill text="Estimée" tone="warn" />}
      </View></ListItem>; })}</Card>}
    <Sheet visible={adding} title="Ajouter un jour férié" onClose={() => setAdding(false)}>
      <Input label="Date (AAAA-MM-JJ)" icon="calendar" placeholder={`${year}-12-25`} keyboardType="numbers-and-punctuation" maxLength={10} value={date} onChangeText={setDate} />
      <Input label="Libellé" maxLength={120} placeholder="Noël" value={label} onChangeText={setLabel} />
      <ErrorText text={error} />
      <Button title="Enregistrer" feedback="confirm" disabled={!/^\d{4}-\d{2}-\d{2}$/.test(date) || !label.trim()} onPress={add} />
    </Sheet>
  </>;
}

/* ---------------- Horaires ---------------- */
function Schedule() {
  const c = useTheme();
  const [days, setDays] = useState<Day[] | null>(null), [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [on, setOn] = useState<number[]>([1, 2, 3, 4, 5]), [start, setStart] = useState('08:00'), [end, setEnd] = useState('17:00'), [grace, setGrace] = useState('10'), [varied, setVaried] = useState(false);
  const load = useCallback(async () => {
    try {
      const d = await api<Day[]>('GET', '/attendance/schedule'); setDays(d); setOn(d.map((x) => x.weekday));
      const f = d[0]; if (f) { setStart(f.startTime); setEnd(f.endTime); setGrace(String(f.graceMinutes)); setVaried(d.some((x) => x.startTime !== f.startTime || x.endTime !== f.endTime || x.graceMinutes !== f.graceMinutes)); } else setVaried(false);
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const g = Number(grace), valid = hhmm.test(start) && hhmm.test(end) && start < end && /^\d{1,3}$/.test(grace) && g <= 120 && on.length > 0;
  const after = (extra: number) => { if (!hhmm.test(start)) return '--:--'; const t = (Number(start.slice(0, 2)) * 60 + Number(start.slice(3)) + (g || 0) + extra) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  async function save() { if (varied && !(await ask('Uniformiser les horaires', 'Les horaires diffèrent selon les jours. Enregistrer appliquera les mêmes horaires aux jours sélectionnés.', 'Continuer'))) return false; setBusy(true); setError(''); setMessage(''); try { await api('PUT', '/attendance/schedule', { days: [...on].sort().map((weekday) => ({ weekday, startTime: start, endTime: end, graceMinutes: g })) }); return () => { setMessage('Horaires enregistrés'); void load(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); return false; } finally { setBusy(false); } }
  if (!days) return <><ErrorText text={error} /><Loading rows={2} /></>;
  return <>
    <ErrorText text={error} /><Notice text={message} />
    {varied && <Notice text="Les horaires actuels diffèrent selon les jours. L’enregistrement les uniformisera." tone="warn" />}
    <Card style={{ gap: 14 }}>
      <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>Horaires de travail</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}><View style={{ flex: 1 }}><Input label="Début de journée" icon="clock" value={start} onChangeText={setStart} placeholder="08:00" maxLength={5} keyboardType="numbers-and-punctuation" /></View><View style={{ flex: 1 }}><Input label="Fin de journée" icon="clock" value={end} onChangeText={setEnd} placeholder="17:00" maxLength={5} keyboardType="numbers-and-punctuation" /></View></View>
      <Input label="Tolérance de retard (minutes)" keyboardType="number-pad" value={grace} onChangeText={setGrace} maxLength={3} />
      <Text style={{ color: c.text2, fontSize: 13, fontWeight: '600' }}>Jours travaillés</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{weekdays.map((w, i) => { const wd = i + 1, active = on.includes(wd); return <Pressable key={w} accessibilityRole="checkbox" accessibilityState={{ checked: active }} onPress={() => setOn(active ? on.filter((x) => x !== wd) : [...on, wd].sort())} style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? c.accent : c.sunken }}><Text style={{ color: active ? '#fff' : c.text2, fontWeight: '700', fontSize: 12 }}>{w}</Text></Pressable>; })}</View>
      <View style={{ backgroundColor: c.sunken, borderRadius: 16, padding: 14, gap: 6 }}>
        <Text style={{ color: c.text, fontWeight: '700' }}>Règles appliquées</Text>
        <Text style={{ color: c.text2, fontSize: 13 }}>• Retard à partir de {after(1)}</Text>
        <Text style={{ color: c.text2, fontSize: 13 }}>• Absent si aucun pointage à {after(0)} passé</Text>
        <Text style={{ color: c.text2, fontSize: 13 }}>• Heures sup avant {hhmm.test(start) ? start : '--:--'} et après {hhmm.test(end) ? end : '--:--'} (au-delà de 15 min)</Text>
      </View>
      <Button title="Enregistrer" feedback="confirm" disabled={!valid} onPress={save} />
    </Card>
  </>;
}
