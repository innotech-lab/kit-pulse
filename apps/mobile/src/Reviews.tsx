import { useEffect, useState, type ReactNode } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Icon as Feather, type IconName } from './icons';
import { siteLocalNow, type ArrivalReview, type ArrivalSignals, type Justification, type User, type WebDevice } from '@kit-pulse/contracts';
import { api, apiBase } from './api';
import { confirmAction } from './Lists';
import { ask, FEEDBACK_MS } from './feedback';
import { Avatar, Button, Card, Chips, Empty, ErrorText, Input, Label, ListItem, Loading, Notice, Pill, Row, Screen, Segmented, Sheet, Title, Touch, useTheme } from './ui';
import { day, isoDay, time } from './time';

function ReviewItem({ title, detail, index, children }: { title: string; detail: string; index: number; children: ReactNode }) {
  const c = useTheme(), [open, setOpen] = useState(false);
  return <ListItem index={index}><Card><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 8 }}><Text style={{ color: c.text, flex: 1, fontWeight: '600' }}>{title}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{detail}</Text></Pressable>{open && <View style={{ gap: 8 }}>{children}</View>}</Card></ListItem>;
}
const deviceVerdicts: Record<string, string> = { OWN: 'Son appareil', OTHER: 'Appareil d’une autre personne', LIKE_OTHER: 'Ressemble à un autre appareil', UNKNOWN: 'Appareil jamais vu' };
const faceVerdicts: Record<string, string> = { MATCH: 'Reconnu', NO_MATCH: 'Non reconnu', NO_FACE: 'Aucun visage détecté', NO_TEMPLATE: 'Visage non enregistré', LIVENESS_FAIL: 'Test du vivant échoué', UNAVAILABLE: 'Non disponible' };
const geoVerdicts: Record<string, string> = { INSIDE: 'Dans le KiT Hub', OUTSIDE: 'Hors du KiT Hub', DENIED: 'Position refusée', UNAVAILABLE: 'Position indisponible', NOT_CONFIGURED: 'Lieu non configuré' };

export function Arrivals({ user }: { user: User }) {
  const c = useTheme(), [selected, setSelected] = useState<ArrivalReview | null>(null), [rejecting, setRejecting] = useState(false);
  const [items, setItems] = useState<ArrivalReview[] | null>(null), [signals, setSignals] = useState<Record<number, ArrivalSignals>>({});
  const [notes, setNotes] = useState<Record<number, string>>({}), [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'PENDING' | 'DONE'>('PENDING');
  async function load() { try { const data = await api<ArrivalReview[]>('GET', '/presence/reviews'); setItems(data); const entries = await Promise.all(data.filter((x) => x.reviewStatus === 'PENDING').map(async (x) => { try { return [x.punchId, await api<ArrivalSignals>('GET', `/presence/reviews/${x.punchId}/signals`)] as const; } catch { return null; } })); setSignals(Object.fromEntries(entries.filter((v) => v !== null))); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }
  useEffect(() => { void load(); }, []);
  async function decide(item: ArrivalReview, approved: boolean) { const note = (notes[item.punchId] ?? '').trim(); if (!approved && note.length < 3) { setError('Un motif est obligatoire pour refuser.'); return false; } setBusy(true); setError(''); try { await api('POST', `/presence/reviews/${item.punchId}`, { status: approved ? 'APPROVED' : 'REJECTED', note: approved ? null : note }); return () => { setSelected(null); setMessage(approved ? `Arrivée de ${item.fullName} validée` : `Arrivée de ${item.fullName} refusée`); void load(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Décision impossible'); return false; } finally { setBusy(false); } }
  const pending = items?.filter((x) => x.reviewStatus === 'PENDING') ?? [], done = items?.filter((x) => x.reviewStatus !== 'PENDING') ?? [];
  const list = filter === 'PENDING' ? pending : done;
  const sig = selected ? signals[selected.punchId] : undefined;
  // Indices en pastilles : vert si rassurant, orange/rouge si douteux.
  const chips = (s: ArrivalSignals | undefined) => !s ? [] : [
    s.face.verdict && { text: s.face.verdict === 'MATCH' ? 'Visage reconnu' : faceVerdicts[s.face.verdict]!, tone: s.face.verdict === 'MATCH' ? 'ok' as const : s.face.verdict === 'UNAVAILABLE' ? 'neutral' as const : 'danger' as const },
    s.geo.verdict && { text: geoVerdicts[s.geo.verdict]!, tone: s.geo.verdict === 'INSIDE' ? 'ok' as const : s.geo.verdict === 'OUTSIDE' ? 'danger' as const : 'warn' as const },
    s.device.verdict && s.device.verdict !== 'OWN' && { text: deviceVerdicts[s.device.verdict]!, tone: 'warn' as const },
  ].filter(Boolean) as { text: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' }[];
  const decision = (x: ArrivalReview) => x.reviewStatus === 'APPROVED' ? { text: 'Validée', tone: 'ok' as const } : x.reviewStatus === 'REJECTED' ? { text: 'Refusée', tone: 'danger' as const } : { text: 'À valider', tone: 'warn' as const };

  return <Screen onRefresh={load} title="Arrivées à valider" subtitle="Chaque arrivée est vérifiée par les RH">
    <ErrorText text={selected ? '' : error} /><Notice text={message} />
    <Chips items={[{ id: 'PENDING', label: 'À valider', count: pending.length }, { id: 'DONE', label: 'Traitées', count: done.length }]} value={filter} onChange={setFilter} />
    {!items ? <Loading /> : !list.length ? <Empty icon="user-check" title={filter === 'PENDING' ? 'Aucune arrivée à valider' : 'Aucune arrivée traitée'} text={filter === 'PENDING' ? 'Les nouvelles arrivées apparaîtront ici.' : undefined} /> :
      <Card style={{ paddingVertical: 4, gap: 0 }}>{list.map((a, i) => { const s = signals[a.punchId], tags = chips(s); return <ListItem key={a.punchId} index={i}>
        <Pressable accessibilityRole="button" onPress={() => { setError(''); setRejecting(false); setSelected(a); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingVertical: 12, borderBottomWidth: i === list.length - 1 ? 0 : 1, borderColor: c.line }}>
          <Avatar name={a.fullName} size={42} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{a.fullName}</Text>
            <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>{a.badgeId} · {a.offline ? `${a.type === 'OUT' ? 'Départ' : 'Arrivée'} hors ligne · ` : ''}{time(a.at)} · {s?.device.label ?? a.deviceLabel ?? 'Appareil non identifié'}</Text>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>{filter === 'DONE' ? <Pill text={decision(a).text} tone={decision(a).tone} /> : tags.length ? tags.map((t) => <Pill key={t.text} text={t.text} tone={t.tone} />) : <Pill text="Indices en cours…" dot={false} />}{!a.hasPhoto && <Pill text="Sans photo" dot={false} />}</View>
          </View>
          <Feather name="chevron-right" size={20} color={c.muted} />
        </Pressable>
      </ListItem>; })}</Card>}

    {/* Fiche d'une arrivée */}
    <Sheet visible={!!selected} title={rejecting ? 'Refuser l’arrivée' : 'Arrivée'} onClose={() => setSelected(null)}>{selected && <>
      <View style={{ alignItems: 'center', gap: 6 }}>
        {selected.hasPhoto ? <Image source={{ uri: `${apiBase}/api/presence/reviews/${selected.punchId}/photo` }} style={{ width: 140, height: 180, borderRadius: 20, backgroundColor: c.sunken }} resizeMode="cover" accessibilityLabel={`Photo de ${selected.fullName}`} /> : <Avatar name={selected.fullName} size={72} />}
        <Text style={{ color: c.text, fontSize: 20, fontWeight: '700' }}>{selected.fullName}</Text>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}><Pill text={selected.badgeId} dot={false} /><Pill text={`${selected.type === 'OUT' ? 'Départ' : 'Arrivée'}${selected.offline ? ' hors ligne' : ''} à ${time(selected.at)}`} dot={false} tone={selected.offline ? 'warn' : undefined} /><Pill text={decision(selected).text} tone={decision(selected).tone} /></View>
        <Text style={{ color: c.muted, textTransform: 'capitalize' }}>{day(selected.workDate)}</Text>
      </View>
      {!rejecting && <Card style={{ paddingVertical: 4, gap: 0 }}>
        <Row icon="monitor" title="Appareil" subtitle={sig ? `${sig.device.verdict ? deviceVerdicts[sig.device.verdict] : 'Non identifié'}${sig.device.label ? ` · ${sig.device.label}` : ''}${sig.device.otherUserName ? ` · ${sig.device.otherUserName}` : ''}` : 'Chargement…'} />
        <Row icon="camera" title="Visage" subtitle={sig ? `${sig.face.verdict ? faceVerdicts[sig.face.verdict] : 'Non disponible'}${sig.face.score !== null ? ` · ressemblance ${Math.round(sig.face.score * 100)} %` : ''}` : 'Chargement…'} />
        <Row icon="pin" title="Lieu" subtitle={sig ? `${sig.geo.verdict ? geoVerdicts[sig.geo.verdict] : 'Non disponible'}${sig.geo.distanceM !== null ? ` · à ${sig.geo.distanceM >= 1000 ? `${(sig.geo.distanceM / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(sig.geo.distanceM)} m`}` : ''}` : 'Chargement…'} last />
      </Card>}
      {selected.offline && <Notice tone="warn" text={`Pointé hors ligne : ${selected.gpsAt ? 'heure GPS' : 'heure du téléphone'} ${time(selected.at)}${selected.deviceAt && selected.gpsAt && Math.abs(new Date(selected.deviceAt).getTime() - new Date(selected.gpsAt).getTime()) > 600_000 ? `, le téléphone indiquait ${time(selected.deviceAt)}` : ''}${selected.receivedAt ? `, reçu à ${time(selected.receivedAt)}` : ''}. Vérifiez avant de valider.`} />}
      {sig?.highConfidence && !selected.offline && !rejecting && <Notice text="Confiance élevée : tous les indices concordent" tone="ok" />}
      {selected.reviewNote ? <Card style={{ gap: 6 }}><Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>MOTIF DU REFUS</Text><Text style={{ color: c.text2 }}>{selected.reviewNote}</Text></Card> : null}
      <ErrorText text={error} />
      {selected.reviewStatus === 'PENDING' && (selected.userId === user.id ? <Text style={{ color: c.muted, textAlign: 'center' }}>Une autre personne doit valider votre arrivée.</Text> : rejecting ? <>
        <Input label="Motif du refus" placeholder="La personne verra ce motif" multiline autoFocus value={notes[selected.punchId] ?? ''} onChangeText={(v) => setNotes({ ...notes, [selected.punchId]: v })} style={{ minHeight: 100 }} />
        <Button title="Refuser l’arrivée" danger feedback="reject" disabled={(notes[selected.punchId] ?? '').trim().length < 3} onPress={async () => (await ask('Refuser cette arrivée ?', 'La personne verra le motif indiqué.', 'Refuser', true)) ? decide(selected, false) : false} />
        <Pressable accessibilityRole="button" onPress={() => setRejecting(false)} style={{ alignSelf: 'center', padding: 8 }}><Text style={{ color: c.muted, fontWeight: '600' }}>Annuler le refus</Text></Pressable>
      </> : <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button title="Refuser" secondary disabled={busy} onPress={() => { setError(''); setRejecting(true); }} /></View>
        <View style={{ flex: 1 }}><Button title="Valider" feedback="confirm" onPress={async () => (await ask('Valider cette arrivée ?', 'La validation sera enregistrée à votre nom.', 'Valider')) ? decide(selected, true) : false} /></View>
      </View>)}
    </>}</Sheet>
  </Screen>;
}

/** prefill : ouvre directement une nouvelle justification (type et date déjà remplis, il ne reste que le motif). */
export function Justifications({ user, initialTeam = false, prefill }: { user: User; initialTeam?: boolean; prefill?: { kind: 'LATE' | 'ABSENCE'; date: string; key: number } | null }) {
  const c = useTheme();
  const manager = user.role === 'ADMIN' || user.role === 'HR';
  const [team, setTeam] = useState(initialTeam && manager), [items, setItems] = useState<Justification[] | null>(null), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [names, setNames] = useState<Map<number, string>>(new Map());
  const [asking, setAsking] = useState(false), [open, setOpen] = useState<Justification | null>(null), [note, setNote] = useState(''), [rejecting, setRejecting] = useState(false);
  const [played, setPlayed] = useState<{ id: number; ok: boolean } | null>(null);
  /** Décision prise dans la fiche : la fiche se ferme aussitôt, l'animation se joue sur le bouton de la carte. */
  async function decideFromSheet(j: Justification, status: 'ACCEPTED' | 'REJECTED') { const after = await review(j, status); if (!after) return; setOpen(null); setPlayed({ id: j.id, ok: status === 'ACCEPTED' }); setTimeout(() => { setPlayed(null); after(); }, FEEDBACK_MS); }
  const [date, setDate] = useState(isoDay(siteLocalNow())), [kind, setKind] = useState<'LATE' | 'ABSENCE'>('LATE'), [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false), [filter, setFilter] = useState<'PENDING' | 'DONE'>('PENDING');
  useEffect(() => { if (prefill) { setTeam(false); setKind(prefill.kind); setDate(prefill.date); setReason(''); setError(''); setAsking(true); } }, [prefill?.key]);
  async function load() { try { setItems(await api<Justification[]>('GET', team ? '/justifications' : '/justifications/me')); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }
  useEffect(() => { setItems(null); void load(); }, [team]);
  useEffect(() => { if (manager) api<{ id: number; fullName: string }[]>('GET', '/users/directory').then((d) => setNames(new Map(d.map((x) => [x.id, x.fullName])))).catch(() => {}); }, [manager]);
  async function submit() { setBusy(true); setError(''); try { await api('POST', '/justifications', { workDate: date, kind, reason: reason.trim() }); return () => { setReason(''); setAsking(false); setMessage('Justification envoyée aux RH'); void load(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Envoi impossible'); return false; } finally { setBusy(false); } }
  async function review(j: Justification, status: 'ACCEPTED' | 'REJECTED') { setBusy(true); setError(''); try { await api('POST', `/justifications/${j.id}/review`, { status, note: note.trim() || null }); return () => { setOpen(null); setNote(''); setMessage(status === 'ACCEPTED' ? 'Justification acceptée' : 'Justification refusée'); void load(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); return false; } finally { setBusy(false); } }
  const who = (j: Justification) => j.userId === user.id ? user.fullName : names.get(j.userId) ?? `Compte ${j.userId}`;
  const label = (j: Justification) => j.kind === 'LATE' ? 'Retard' : 'Absence';
  const status = (j: Justification) => j.status === 'PENDING' ? { text: 'En attente', tone: 'warn' as const } : j.status === 'ACCEPTED' ? { text: 'Acceptée', tone: 'ok' as const } : { text: 'Refusée', tone: 'danger' as const };
  const longDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const pending = items?.filter((j) => j.status === 'PENDING') ?? [], done = items?.filter((j) => j.status !== 'PENDING') ?? [];
  const list = filter === 'PENDING' ? pending : done;
  return <Screen onRefresh={load} title={team ? 'Justifications à traiter' : 'Mes justifications'} subtitle="Retards et absences">
    {manager && <Segmented items={[{ id: 'team', label: 'À traiter' }, { id: 'mine', label: 'Les miennes' }]} value={team ? 'team' : 'mine'} onChange={(v) => { setTeam(v === 'team'); setFilter('PENDING'); }} />}
    {!team && <Button title="Nouvelle justification" icon="file-text" onPress={() => { setError(''); setAsking(true); }} />}
    <ErrorText text={open || asking ? '' : error} /><Notice text={message} />
    <Chips items={[{ id: 'PENDING', label: 'En attente', count: pending.length }, { id: 'DONE', label: 'Traitées', count: done.length }]} value={filter} onChange={setFilter} />
    {!items ? <Loading /> : !list.length ? <Empty icon="file-text" title={filter === 'PENDING' ? 'Rien à traiter' : 'Aucune justification traitée'} text={filter === 'PENDING' && team ? 'Les nouvelles demandes apparaîtront ici.' : undefined} /> :
      list.map((j, i) => { const s = status(j); return <ListItem key={j.id} index={i}><Touch label={`${label(j)} de ${who(j)}`} onPress={() => { setError(''); setNote(''); setRejecting(false); setOpen(j); }} style={{ backgroundColor: c.surface, borderRadius: 22, padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar name={who(j)} size={42} />
          <View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }}>{who(j)}</Text><Text style={{ color: c.muted, fontSize: 12, textTransform: 'capitalize' }}>{label(j)} · {longDay(j.workDate)}</Text></View>
          <Pill text={s.text} tone={s.tone} />
        </View>
        <Text style={{ color: c.text2, fontSize: 14, lineHeight: 20 }} numberOfLines={2}>« {j.reason} »</Text>
        {team && j.status === 'PENDING' && j.userId !== user.id && <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button title="Refuser" height={42} secondary feedback="reject" celebrate={played?.id === j.id && !played.ok} disabled={busy} onPress={() => { setError(''); setNote(''); setRejecting(true); setOpen(j); }} /></View>
          <View style={{ flex: 1 }}><Button title="Accepter" height={42} feedback="confirm" celebrate={played?.id === j.id && played.ok} onPress={async () => (await ask('Accepter cette justification ?', `${label(j)} de ${who(j)} du ${longDay(j.workDate)}.`, 'Accepter')) ? review(j, 'ACCEPTED') : false} /></View>
        </View>}
      </Touch></ListItem>; })}

    {/* Détail : motif complet + décision */}
    <Sheet visible={!!open} title={open ? `${rejecting ? 'Refuser · ' : ''}${label(open)} · ${who(open)}` : ''} onClose={() => setOpen(null)}>{open && <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Avatar name={who(open)} size={52} /><View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{who(open)}</Text><Text style={{ color: c.muted, textTransform: 'capitalize' }}>{label(open)} · {longDay(open.workDate)}</Text></View><Pill text={status(open).text} tone={status(open).tone} /></View>
      <Card style={{ gap: 6 }}><Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>MOTIF</Text><Text style={{ color: c.text, fontSize: 15, lineHeight: 22 }}>{open.reason}</Text></Card>
      {open.reviewNote ? <Card style={{ gap: 6 }}><Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>RÉPONSE DES RH</Text><Text style={{ color: c.text2 }}>{open.reviewNote}</Text></Card> : null}
      <ErrorText text={error} />
      {team && open.status === 'PENDING' && (open.userId === user.id ? <Text style={{ color: c.muted, textAlign: 'center' }}>Une autre personne doit traiter votre propre justification.</Text> : rejecting ? <>
        {/* Mode refus : seulement le motif et le bouton Refuser */}
        <Input label="Motif du refus" placeholder="La personne verra ce motif" multiline value={note} onChangeText={setNote} maxLength={500} autoFocus style={{ minHeight: 100 }} />
        <Button title="Refuser la justification" danger disabled={busy || note.trim().length < 3} onPress={async () => { if (await ask('Refuser cette justification ?', 'La personne verra le motif et la journée restera non justifiée.', 'Refuser', true)) await decideFromSheet(open, 'REJECTED'); }} />
        <Pressable accessibilityRole="button" onPress={() => setRejecting(false)} style={{ alignSelf: 'center', padding: 8 }}><Text style={{ color: c.muted, fontWeight: '600' }}>Annuler le refus</Text></Pressable>
      </> : <>
        <Input label="Note pour la personne (facultatif)" multiline value={note} onChangeText={setNote} maxLength={500} style={{ minHeight: 90 }} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button title="Refuser" secondary onPress={() => setRejecting(true)} /></View>
          <View style={{ flex: 1 }}><Button title="Accepter" disabled={busy} onPress={() => void decideFromSheet(open, 'ACCEPTED')} /></View>
        </View>
      </>)}
    </>}</Sheet>

    {/* Nouvelle justification */}
    <Sheet visible={asking} title="Nouvelle justification" onClose={() => setAsking(false)}>
      <Segmented items={[{ id: 'LATE', label: 'Retard' }, { id: 'ABSENCE', label: 'Absence' }]} value={kind} onChange={setKind} />
      <Input label="Date (AAAA-MM-JJ)" icon="calendar" value={date} onChangeText={setDate} maxLength={10} keyboardType="numbers-and-punctuation" />
      <Input label="Motif" multiline autoFocus={!!prefill} value={reason} onChangeText={setReason} maxLength={1000} placeholder="Expliquez la raison à la RH" />
      <ErrorText text={error} />
      <Button title="Envoyer aux RH" feedback="send" disabled={!reason.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)} onPress={submit} />
    </Sheet>
  </Screen>;
}

export function Devices() {
  const [items, setItems] = useState<WebDevice[] | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function load() { try { setItems(await api<WebDevice[]>('GET', '/devices/web')); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }
  useEffect(() => { void load(); }, []);
  async function act(id: number, action: 'approve' | 'revoke') { setBusy(true); try { await api('POST', `/devices/web/${id}/${action}`); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { setBusy(false); } }
  return <Screen onRefresh={load} title="Appareils" subtitle="Appareils du pointage web"><ErrorText text={error} />{!items ? <Loading /> : !items.length ? <Card><Label muted>Aucun appareil enregistré</Label></Card> : items.map((d, index) => <ReviewItem key={d.id} index={index} title={d.label} detail={d.status === 'APPROVED' ? 'OK' : d.status === 'PENDING' ? 'En attente' : 'Révoqué'}><Label>{d.ownerName} · {d.status === 'APPROVED' ? 'Approuvé' : d.status === 'PENDING' ? 'En attente' : 'Révoqué'}</Label>{d.status !== 'APPROVED' && <Button title="Approuver" disabled={busy} onPress={() => void act(d.id, 'approve')} />}{d.status !== 'REVOKED' && <Button title="Révoquer" secondary disabled={busy} onPress={() => confirmAction('Révoquer cet appareil ?', d.label, () => void act(d.id, 'revoke'), true)} />}</ReviewItem>)}</Screen>;
}
