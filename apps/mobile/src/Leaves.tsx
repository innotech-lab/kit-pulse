import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon as Feather, type IconName } from './icons';
import { siteLocalNow, LeaveRequestInput, type Leave, type LeaveKind, type User } from '@kit-pulse/contracts';
import { api } from './api';
import { ask, FEEDBACK_MS } from './feedback';
import { hasPlaceholder, letterTemplate } from './letters';
import { shareLeavePdf } from './leavePdf';
import { Avatar, Button, Card, Chips, Empty, ErrorText, Input, ListItem, Loading, Notice, Pill, Screen, Sheet, Touch, useTheme } from './ui';
import { day, isoDay } from './time';

const labels: Record<LeaveKind, string> = { ANNUAL: 'Congé annuel', SICK: 'Congé maladie', MATERNITY: 'Congé de maternité', PATERNITY: 'Congé de paternité', FAMILY: 'Congé de circonstance', UNPAID: 'Congé sans solde', OTHER: 'Autre congé' };
const statuses = { PENDING: 'En attente', APPROVED: 'Accordé', REJECTED: 'Refusé', CANCELLED: 'Annulé' } as const;
export function Leaves({ user }: { user: User }) {
  const c = useTheme();
  const manager = user.role === 'ADMIN' || user.role === 'HR';
  const [mine, setMine] = useState<Leave[] | null>(null), [all, setAll] = useState<Leave[] | null>(null), [asking, setAsking] = useState(false);
  // Mêmes onglets que le web : À traiter, En cours et à venir, Historique, Mes demandes.
  const [tab, setTab] = useState<'todo' | 'current' | 'history' | 'mine'>(manager ? 'todo' : 'mine');
  const team = tab !== 'mine';
  const [kind, setKind] = useState<LeaveKind>('ANNUAL'), [startDate, setStartDate] = useState(isoDay(siteLocalNow())), [endDate, setEndDate] = useState(isoDay(siteLocalNow()));
  const [subject, setSubject] = useState('Demande de congé annuel'), [letter, setLetter] = useState('');
  const [notes, setNotes] = useState<Record<number, string>>({}), [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  async function load() { try { const [m, a] = await Promise.all([api<Leave[]>('GET', '/leaves/me'), manager ? api<Leave[]>('GET', '/leaves') : Promise.resolve(null)]); setMine(m); setAll(a); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }
  useEffect(() => { void load(); }, []);
  async function submit() {
    const parsed = LeaveRequestInput.safeParse({ kind, startDate, endDate, subject, letter });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Demande invalide'); return false; }
    if (hasPlaceholder(letter)) { setError('Complétez les passages entre crochets avant l’envoi.'); return false; }
    setBusy(true); setError(''); try { await api('POST', '/leaves', parsed.data); return () => { setAsking(false); setLetter(''); setMessage('Demande envoyée aux RH'); setTab('mine'); void load(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Envoi impossible'); return false; } finally { setBusy(false); }
  }
  async function decide(item: Leave, approved: boolean) {
    const note = (notes[item.id] ?? '').trim();
    if (!approved && note.length < 3) { setError('Indiquez le motif du refus (3 caractères minimum).'); return false; }
    setBusy(true); setError(''); try { await api('POST', `/leaves/${item.id}/decision`, approved ? { status: 'APPROVED', grantedStart: item.startDate, grantedEnd: item.endDate, note: note || null } : { status: 'REJECTED', note }); return () => { setMessage(approved ? 'Congé accordé' : 'Congé refusé'); void load(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Décision impossible'); return false; } finally { setBusy(false); }
  }
  async function withdraw(item: Leave) { setBusy(true); try { await api('POST', `/leaves/${item.id}/withdraw`); return () => { setMessage('Demande retirée'); void load(); }; } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); return false; } finally { setBusy(false); } }
  const [open, setOpen] = useState<Leave | null>(null), [rejecting, setRejecting] = useState(false), [exporting, setExporting] = useState(false);
  const [played, setPlayed] = useState<{ id: number; ok: boolean } | null>(null);
  /** Décision prise dans la fiche : la fiche se ferme aussitôt, l'animation se joue sur le bouton de la carte. */
  async function decideFromSheet(l: Leave, approved: boolean) { const after = await decide(l, approved); if (!after) return; setOpen(null); setPlayed({ id: l.id, ok: approved }); setTimeout(() => { setPlayed(null); after(); }, FEEDBACK_MS); }
  const longDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  const period = (l: Leave) => l.startDate === l.endDate ? `le ${longDay(l.startDate)}` : `du ${longDay(l.startDate)} au ${longDay(l.endDate)}`;
  const tone = (s: Leave['status']) => s === 'PENDING' ? 'warn' as const : s === 'APPROVED' ? 'ok' as const : s === 'REJECTED' ? 'danger' as const : 'neutral' as const;
  const today = isoDay(siteLocalNow());
  const granted = (l: Leave) => ({ from: l.grantedStart ?? l.startDate, to: l.grantedEnd ?? l.endDate });
  const others = (all ?? []).filter((l) => l.userId !== user.id);
  const pendingList = others.filter((l) => l.status === 'PENDING');
  const currentList = others.filter((l) => l.status === 'APPROVED' && granted(l).to >= today).sort((a, b) => granted(a).from.localeCompare(granted(b).from));
  const historyList = others.filter((l) => l.status !== 'PENDING' && !currentList.includes(l));
  const onLeaveNow = currentList.filter((l) => granted(l).from <= today).length;
  const items = tab === 'mine' ? mine : all === null ? null : tab === 'todo' ? pendingList : tab === 'current' ? currentList : historyList;
  const shown = items ?? [];
  const stateText = (l: Leave) => l.status !== 'APPROVED' ? statuses[l.status] : granted(l).from > today ? 'À venir' : granted(l).to >= today ? 'En congé' : 'Terminé';
  const running = (l: Leave) => l.status === 'APPROVED' && granted(l).to >= today;
  /** Congé accordé en cours ou à venir : l'annuler (pas commencé) ou l'arrêter (retour anticipé). */
  async function stop(l: Leave) {
    const started = granted(l).from <= today;
    if (!(await ask(started ? 'Arrêter ce congé aujourd’hui ?' : 'Annuler ce congé ?', started ? 'Le congé s’arrêtera hier ; les jours passés restent en congé. La personne est notifiée.' : 'Le congé ne comptera plus. La personne est notifiée.', started ? 'Arrêter' : 'Annuler le congé', true))) return false;
    setBusy(true); setError('');
    try { await api('POST', `/leaves/${l.id}/cancel`, { note: (notes[l.id] ?? '').trim() || null }); return () => { setOpen(null); setMessage(started ? 'Congé arrêté, la personne est notifiée' : 'Congé annulé, la personne est notifiée'); void load(); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); return false; } finally { setBusy(false); }
  }
  const canDecide = (l: Leave) => team && l.status === 'PENDING' && l.userId !== user.id;
  const accept = async (l: Leave) => (await ask('Accorder ce congé ?', `${labels[l.kind]} de ${l.fullName} ${period(l)}.`, 'Accorder')) ? decide(l, true) : false;
  const close = (f: false | (() => void)) => f && (() => { setOpen(null); f(); });
  return <Screen title="Congés" subtitle={manager ? `${pendingList.length} à traiter · ${onLeaveNow} en congé aujourd’hui` : 'Vos demandes et leurs décisions'} onRefresh={load}>
    <Button title="Demander un congé" icon="sun" onPress={() => { setError(''); setAsking(true); }} />
    {manager && <Chips items={[{ id: 'todo', label: 'À traiter', count: pendingList.length }, { id: 'current', label: 'En cours et à venir', count: currentList.length }, { id: 'history', label: 'Historique' }, { id: 'mine', label: 'Mes demandes' }]} value={tab} onChange={(v) => { setTab(v); setMessage(''); }} />}
    <ErrorText text={open || asking ? '' : error} /><Notice text={message} />

    {!items ? <Loading /> : !shown.length ? <Empty icon="calendar" title={{ todo: 'Aucune demande à traiter', current: 'Personne en congé', history: 'Aucun historique', mine: 'Aucune demande de congé' }[tab]} text={{ todo: 'Les nouvelles demandes arriveront ici, avec une notification.', current: 'Les congés accordés, en cours et à venir, apparaîtront ici.', history: 'Les demandes traitées apparaîtront ici.', mine: 'Vos prochaines demandes apparaîtront ici.' }[tab]} /> :
      shown.map((l, i) => <ListItem key={l.id} index={i}><Touch label={`${labels[l.kind]} ${l.fullName}`} onPress={() => { setError(''); setRejecting(false); setOpen(l); }} style={{ backgroundColor: c.surface, borderRadius: 22, padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {team ? <Avatar name={l.fullName} size={42} /> : <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}><Feather name="sun" size={18} color={c.text2} /></View>}
          <View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }}>{team ? l.fullName : labels[l.kind]}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{team ? `${labels[l.kind]} · ` : ''}{period(l)} · {l.workDays} j</Text></View>
          <Pill text={stateText(l)} tone={tone(l.status)} />
        </View>
        <Text style={{ color: c.text2, fontSize: 14, lineHeight: 20 }} numberOfLines={2}><Text style={{ fontWeight: '700', color: c.text }}>{l.subject}</Text>{l.letter ? ` · ${l.letter.replace(/\s+/g, ' ')}` : ''}</Text>
        {canDecide(l) && <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button title="Refuser" height={42} secondary feedback="reject" celebrate={played?.id === l.id && !played.ok} onPress={() => { setError(''); setRejecting(true); setOpen(l); }} /></View>
          <View style={{ flex: 1 }}><Button title="Accorder" height={42} feedback="confirm" celebrate={played?.id === l.id && played.ok} onPress={() => accept(l)} /></View>
        </View>}
      </Touch></ListItem>)}

    {/* Détail : lettre complète et décision */}
    <Sheet visible={!!open} title={open ? `${rejecting ? 'Refuser · ' : ''}${labels[open.kind]}` : ''} onClose={() => setOpen(null)}>{open && <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Avatar name={open.fullName} size={52} /><View style={{ flex: 1 }}><Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{open.fullName}</Text><Text style={{ color: c.muted }}>{period(open)} · {open.workDays} jour{open.workDays > 1 ? 's' : ''} de travail</Text></View><Pill text={stateText(open)} tone={tone(open.status)} /></View>
      <Card style={{ gap: 8 }}><Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>OBJET</Text><Text style={{ color: c.text, fontWeight: '700' }}>{open.subject}</Text><Text style={{ color: c.muted, fontSize: 12, fontWeight: '700', marginTop: 6 }}>LETTRE</Text><Text style={{ color: c.text2, lineHeight: 21 }}>{open.letter}</Text></Card>
      {manager && <Button title={exporting ? 'Préparation du PDF…' : 'Exporter en PDF'} icon="download" secondary disabled={exporting} onPress={() => { setExporting(true); void shareLeavePdf(open, user.fullName).catch((e: Error) => setError(`Export impossible : ${e.message}`)).finally(() => setExporting(false)); }} />}
      {open.reviewNote ? <Card style={{ gap: 6 }}><Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>RÉPONSE DES RH</Text><Text style={{ color: c.text2 }}>{open.reviewNote}</Text></Card> : null}
      <ErrorText text={error} />
      {canDecide(open) && (rejecting ? <>
        {/* Mode refus : seulement le motif et le bouton Refuser */}
        <Input label="Motif du refus" placeholder="La personne verra ce motif" multiline autoFocus value={notes[open.id] ?? ''} onChangeText={(t) => setNotes({ ...notes, [open.id]: t })} style={{ minHeight: 100 }} />
        <Button title="Refuser le congé" danger disabled={busy || (notes[open.id] ?? '').trim().length < 3} onPress={async () => { if (await ask('Refuser ce congé ?', `${open.fullName} sera notifié du refus et du motif.`, 'Refuser', true)) await decideFromSheet(open, false); }} />
        <Pressable accessibilityRole="button" onPress={() => setRejecting(false)} style={{ alignSelf: 'center', padding: 8 }}><Text style={{ color: c.muted, fontWeight: '600' }}>Annuler le refus</Text></Pressable>
      </> : <>
        <Input label="Note pour la personne (facultatif)" multiline value={notes[open.id] ?? ''} onChangeText={(t) => setNotes({ ...notes, [open.id]: t })} style={{ minHeight: 90 }} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button title="Refuser" secondary onPress={() => setRejecting(true)} /></View>
          <View style={{ flex: 1 }}><Button title="Accorder" disabled={busy} onPress={async () => { if (await ask('Accorder ce congé ?', `${labels[open.kind]} de ${open.fullName} ${period(open)}.`, 'Accorder')) await decideFromSheet(open, true); }} /></View>
        </View>
      </>)}
      {team && running(open) && <>
        <Input label="Motif (facultatif)" placeholder="Ex. retour anticipé" multiline value={notes[open.id] ?? ''} onChangeText={(t) => setNotes({ ...notes, [open.id]: t })} style={{ minHeight: 80 }} />
        <Button title={granted(open).from <= today ? 'Arrêter le congé (retour anticipé)' : 'Annuler le congé'} secondary feedback="reject" onPress={() => stop(open)} />
      </>}
      {!team && open.status === 'PENDING' && <Button title="Retirer la demande" secondary feedback="delete" onPress={async () => (await ask('Retirer cette demande ?', 'Les RH ne la traiteront pas.', 'Retirer', true)) ? close(await withdraw(open)) : false} />}
    </>}</Sheet>

    {/* Nouvelle demande */}
    <Sheet visible={asking} title="Demander un congé" onClose={() => setAsking(false)}>
      <Text style={{ color: c.text2, fontSize: 13, fontWeight: '600' }}>Type de congé</Text>
      <Chips items={(Object.keys(labels) as LeaveKind[]).map((k) => ({ id: k, label: labels[k] }))} value={kind} onChange={(k) => { setKind(k); setSubject(`Demande de ${labels[k].toLowerCase()}`); }} />
      <View style={{ flexDirection: 'row', gap: 10 }}><View style={{ flex: 1 }}><Input label="Début (AAAA-MM-JJ)" icon="calendar" value={startDate} onChangeText={setStartDate} maxLength={10} keyboardType="numbers-and-punctuation" /></View><View style={{ flex: 1 }}><Input label="Fin" icon="calendar" value={endDate} onChangeText={setEndDate} maxLength={10} keyboardType="numbers-and-punctuation" /></View></View>
      <Input label="Objet" value={subject} onChangeText={setSubject} maxLength={150} />
      <Button title="Utiliser le modèle de lettre" secondary icon="file-text" onPress={async () => { if (!letter || await ask('Remplacer votre texte ?', 'Le modèle remplacera la lettre en cours.', 'Remplacer')) setLetter(letterTemplate(kind, startDate, endDate)); }} />
      <Input label="Lettre aux RH" multiline value={letter} onChangeText={setLetter} maxLength={5000} />
      <Text style={{ color: c.muted, fontSize: 12 }}>Relisez et complétez les passages entre crochets avant l’envoi.</Text>
      <ErrorText text={error} />
      <Button title="Envoyer la demande" feedback="send" onPress={submit} />
    </Sheet>
  </Screen>;
}
