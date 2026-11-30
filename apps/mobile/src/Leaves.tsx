import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LeaveRequestInput, type Leave, type LeaveKind, type User } from '@kit-pulse/contracts';
import { api } from './api';
import { confirmAction } from './Lists';
import { hasPlaceholder, letterTemplate } from './letters';
import { Button, Card, ErrorText, Input, Label, ListItem, Loading, Screen, Title, useTheme } from './ui';
import { day, isoDay } from './time';

const labels: Record<LeaveKind, string> = { ANNUAL: 'Congé annuel', SICK: 'Congé maladie', MATERNITY: 'Congé de maternité', PATERNITY: 'Congé de paternité', FAMILY: 'Congé de circonstance', UNPAID: 'Congé sans solde', OTHER: 'Autre congé' };
const statuses = { PENDING: 'En attente', APPROVED: 'Accordé', REJECTED: 'Refusé', CANCELLED: 'Annulé' } as const;
export function Leaves({ user }: { user: User }) {
  const c = useTheme(), [expanded, setExpanded] = useState<number | null>(null);
  const manager = user.role === 'ADMIN' || user.role === 'HR';
  const [items, setItems] = useState<Leave[] | null>(null), [team, setTeam] = useState(false), [asking, setAsking] = useState(false);
  const [kind, setKind] = useState<LeaveKind>('ANNUAL'), [startDate, setStartDate] = useState(isoDay(new Date())), [endDate, setEndDate] = useState(isoDay(new Date()));
  const [subject, setSubject] = useState('Demande de congé annuel'), [letter, setLetter] = useState('');
  const [notes, setNotes] = useState<Record<number, string>>({}), [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  async function load() { try { setItems(await api<Leave[]>('GET', team && manager ? '/leaves' : '/leaves/me')); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }
  useEffect(() => { setItems(null); void load(); }, [team]);
  async function submit() {
    const parsed = LeaveRequestInput.safeParse({ kind, startDate, endDate, subject, letter });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Demande invalide'); return; }
    if (hasPlaceholder(letter)) { setError('Complétez les passages entre crochets avant l’envoi.'); return; }
    setBusy(true); setError(''); try { await api('POST', '/leaves', parsed.data); setAsking(false); setLetter(''); setMessage('Demande envoyée aux RH'); setTeam(false); if (!team) await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Envoi impossible'); } finally { setBusy(false); }
  }
  async function decide(item: Leave, approved: boolean) {
    const note = (notes[item.id] ?? '').trim();
    if (!approved && note.length < 3) { setError('Indiquez le motif du refus (3 caractères minimum).'); return; }
    setBusy(true); setError(''); try { await api('POST', `/leaves/${item.id}/decision`, approved ? { status: 'APPROVED', grantedStart: item.startDate, grantedEnd: item.endDate, note: note || null } : { status: 'REJECTED', note }); setMessage(approved ? 'Congé accordé' : 'Congé refusé'); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Décision impossible'); } finally { setBusy(false); }
  }
  async function withdraw(item: Leave) { setBusy(true); try { await api('POST', `/leaves/${item.id}/withdraw`); setMessage('Demande retirée'); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { setBusy(false); } }
  return <Screen title="Congés" subtitle="Vos demandes et leurs décisions" onRefresh={load}>{manager && <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Button title="Mes demandes" secondary={team} onPress={() => setTeam(false)} /></View><View style={{ flex: 1 }}><Button title="À traiter" secondary={!team} onPress={() => setTeam(true)} /></View></View>}<Button title={asking ? 'Fermer le formulaire' : 'Demander un congé'} secondary={asking} onPress={() => { setAsking(!asking); setError(''); }} /><ErrorText text={error} />{message ? <Label>{message}</Label> : null}
    {asking && <Card><Title>Nouvelle demande</Title><Label>Type de congé</Label><View style={{ gap: 8 }}>{(Object.keys(labels) as LeaveKind[]).map((k) => <Button key={k} title={labels[k]} secondary={kind !== k} onPress={() => { setKind(k); setSubject(`Demande de ${labels[k].toLowerCase()}`); }} />)}</View><Input label="Début · AAAA-MM-JJ" value={startDate} onChangeText={setStartDate} placeholder="2026-12-14" /><Input label="Fin · AAAA-MM-JJ" value={endDate} onChangeText={setEndDate} placeholder="2026-12-18" /><Input label="Objet" value={subject} onChangeText={setSubject} maxLength={150} /><Button title="Utiliser le modèle de lettre" secondary onPress={() => { if (letter) confirmAction('Remplacer votre texte ?', 'Le modèle remplacera la lettre en cours.', () => setLetter(letterTemplate(kind, startDate, endDate))); else setLetter(letterTemplate(kind, startDate, endDate)); }} /><Input label="Lettre aux RH" multiline value={letter} onChangeText={setLetter} maxLength={5000} /><Label muted>Relisez et complétez votre lettre avant l’envoi</Label><Button title={busy ? 'Envoi…' : 'Envoyer la demande'} disabled={busy} onPress={() => void submit()} /></Card>}
    {!items ? <Loading /> : !items.filter((item) => !team || item.status === 'PENDING').length ? <View style={{ alignItems: 'center', paddingVertical: 40, gap: 8 }}><Feather name="calendar" size={24} color={c.muted} /><Text style={{ color: c.text, textAlign: 'center', fontWeight: '500' }}>Aucune demande de congé</Text><Text style={{ color: c.muted, textAlign: 'center', fontSize: 14 }}>{team ? 'Les demandes à traiter apparaîtront ici.' : 'Vos prochaines demandes apparaîtront ici.'}</Text></View> : <Card>{items.filter((item) => !team || item.status === 'PENDING').map((item, index) => <ListItem key={item.id} index={index}><Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === item.id }} onPress={() => setExpanded(expanded === item.id ? null : item.id)} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '600' }}>{team ? item.fullName : item.subject}</Text><Text style={{ color: c.muted, fontSize: 14 }}>{day(item.startDate)} – {day(item.endDate)}</Text></View><Text style={{ color: c.muted, fontSize: 12 }}>{statuses[item.status]}</Text></Pressable>{expanded === item.id && <View style={{ gap: 8, paddingBottom: 16 }}><Label>{labels[item.kind]} · {item.workDays} jours de travail</Label><Label>{item.letter}</Label>{item.reviewNote && <Label>Réponse des RH : {item.reviewNote}</Label>}{!team && item.status === 'PENDING' && <Button title="Retirer la demande" secondary disabled={busy} onPress={() => confirmAction('Retirer cette demande ?', 'Les RH ne la traiteront pas.', () => void withdraw(item), true)} />}{team && item.status === 'PENDING' && item.userId !== user.id && <><Input label="Note ou motif du refus" value={notes[item.id] ?? ''} onChangeText={(text) => setNotes({ ...notes, [item.id]: text })} multiline /><Button title="Accorder les dates demandées" disabled={busy} onPress={() => confirmAction('Accorder ce congé ?', 'Les dates demandées seront accordées.', () => void decide(item, true))} /><Button title="Refuser" secondary disabled={busy} onPress={() => confirmAction('Refuser cette demande ?', 'Le motif saisi sera transmis.', () => void decide(item, false), true)} /></>}</View>}</ListItem>)}</Card>}
  </Screen>;
}
