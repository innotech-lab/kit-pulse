// Mes tâches : compteur en en-tête, objectif du jour, filtres, cartes avec progression, fiche détail
// (progression, statut, note, terminer) et création (pour soi, ou attribuée par RH, admin, coordination).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { siteLocalNow, type DirectoryEntry, type Task, type TaskPriority, type TaskStatus, type User } from '@kit-pulse/contracts';
import { api } from './api';
import { Icon } from './icons';
import { Button, Card, Chips, Empty, ErrorText, Input, ListItem, Loading, Notice, Pill, Progress, Screen, Sheet, Touch, useTheme, type Tone } from './ui';
import { day, isoDay } from './time';

const STATUS: Record<TaskStatus, string> = { TODO: 'À faire', DOING: 'En cours', BLOCKED: 'Bloquée', DONE: 'Terminée', CANCELLED: 'Annulée' };
const PRIORITY: Record<TaskPriority, string> = { LOW: 'Basse', NORMAL: 'Normale', HIGH: 'Haute', URGENT: 'Urgente' };
const PRIO_TONE: Record<TaskPriority, Tone> = { LOW: 'neutral', NORMAL: 'neutral', HIGH: 'warn', URGENT: 'danger' };
const RANK: Record<TaskPriority, number> = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
type Filter = 'all' | 'today' | 'doing' | 'late' | 'done';

export function Tasks({ user }: { user: User }) {
  const c = useTheme(), canAssign = user.role === 'ADMIN' || user.role === 'HR' || user.role === 'COORDINATOR';
  const today = isoDay(siteLocalNow()), year = siteLocalNow().getFullYear();
  const [tasks, setTasks] = useState<Task[] | null>(null), [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>('all'), [open, setOpen] = useState<Task | null>(null);
  const [draft, setDraft] = useState({ progress: 0, status: 'TODO' as TaskStatus, note: '' });
  const [creating, setCreating] = useState(false), [people, setPeople] = useState<DirectoryEntry[]>([]);
  const empty = { title: '', description: '', priority: 'NORMAL' as TaskPriority, workDate: today, dueDate: '', start: '', end: '', assigneeId: user.id };
  const [form, setForm] = useState(empty);
  const load = useCallback(async () => { try { setTasks(await api<Task[]>('GET', `/tasks/me?from=${year}-01-01&to=${year}-12-31`)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }, [year]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (canAssign) api<DirectoryEntry[]>('GET', '/users/directory').then(setPeople).catch(() => {}); }, [canAssign]);

  const late = (t: Task) => t.status !== 'DONE' && t.status !== 'CANCELLED' && (t.dueDate ?? t.workDate) < today;
  const active = (tasks ?? []).filter((t) => t.status !== 'DONE' && t.status !== 'CANCELLED');
  const todayTasks = (tasks ?? []).filter((t) => t.workDate <= today && (t.dueDate ?? t.workDate) >= today || (t.workDate === today));
  const doneToday = todayTasks.filter((t) => t.status === 'DONE').length;
  const lists: Record<Filter, Task[]> = {
    all: active, today: todayTasks, doing: active.filter((t) => t.status === 'DOING' || t.status === 'BLOCKED'), late: active.filter(late), done: (tasks ?? []).filter((t) => t.status === 'DONE'),
  };
  const shown = useMemo(() => [...lists[filter]].sort((a, b) => Number(a.status === 'DONE') - Number(b.status === 'DONE') || RANK[a.priority] - RANK[b.priority] || (a.dueDate ?? a.workDate).localeCompare(b.dueDate ?? b.workDate)), [tasks, filter]);

  function openTask(t: Task) { setError(''); setDraft({ progress: t.progress, status: t.status === 'DONE' ? 'DOING' : t.status, note: '' }); setOpen(t); }
  async function saveProgress(t: Task, progress: number, status: TaskStatus) {
    setBusy(true); setError('');
    try { await api('POST', `/tasks/${t.id}/progress`, { progress, status, note: draft.note.trim() || null }); return () => { setOpen(null); setMessage(status === 'DONE' ? 'Tâche terminée, bravo !' : 'Progression enregistrée'); void load(); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); return false; } finally { setBusy(false); }
  }
  async function create() {
    if (!form.title.trim()) { setError('Indiquez un titre.'); return false; }
    if ((form.start === '') !== (form.end === '') || (form.start && (!hhmm.test(form.start) || !hhmm.test(form.end) || form.start >= form.end))) { setError('Créneau : une heure de début et de fin (HH:MM, la fin après le début), ou aucune.'); return false; }
    if (form.dueDate && form.dueDate < form.workDate) { setError('L’échéance doit suivre la date de début.'); return false; }
    setBusy(true); setError('');
    try {
      await api('POST', '/tasks', { title: form.title.trim(), description: form.description.trim() || null, assigneeId: canAssign ? form.assigneeId : user.id, priority: form.priority, workDate: form.workDate, dueDate: form.dueDate || null, startTime: form.start || null, endTime: form.end || null });
      return () => { setCreating(false); setForm(empty); setMessage(form.assigneeId !== user.id ? 'Tâche attribuée, la personne est notifiée' : 'Tâche ajoutée'); void load(); };
    } catch (e) { setError(e instanceof Error ? e.message : 'Création impossible'); return false; } finally { setBusy(false); }
  }

  return <Screen title="Mes tâches" onRefresh={load} right={<Touch label="Nouvelle tâche" onPress={() => { setError(''); setForm(empty); setCreating(true); }} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', shadowColor: c.accent, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}><Text style={{ color: '#fff', fontSize: 26, fontWeight: '500', marginTop: -2 }}>+</Text></Touch>}>
    {/* En-tête : compteur et objectif du jour */}
    <View style={{ gap: 2 }}>
      <Text style={{ color: c.muted, fontSize: 15 }}>Vous avez</Text>
      <Text style={{ color: c.text, fontSize: 38, fontWeight: '700', letterSpacing: -1 }}>{active.length} tâche{active.length > 1 ? 's' : ''} <Text style={{ color: c.muted, fontWeight: '500' }}>en cours</Text></Text>
    </View>
    {todayTasks.length > 0 && <View style={{ backgroundColor: c.text, borderRadius: 22, padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}><Icon name="check-square" size={16} color="#fff" /></View>
        <Text style={{ flex: 1, color: '#fff', fontWeight: '700' }}>Objectif du jour</Text>
        <Text style={{ color: '#fff', fontWeight: '800', fontVariant: ['tabular-nums'] }}>{doneToday} / {todayTasks.length}</Text>
      </View>
      <Progress value={todayTasks.length ? (doneToday / todayTasks.length) * 100 : 0} onDark height={6} />
    </View>}

    <Chips items={[
      { id: 'all', label: 'Toutes', count: lists.all.length }, { id: 'today', label: 'Aujourd’hui', count: lists.today.length },
      { id: 'doing', label: 'En cours', count: lists.doing.length }, { id: 'late', label: 'En retard', count: lists.late.length }, { id: 'done', label: 'Terminées', count: lists.done.length },
    ]} value={filter} onChange={setFilter} />
    <ErrorText text={open || creating ? '' : error} /><Notice text={message} />

    {!tasks ? <Loading rows={3} /> : !shown.length ? <Empty icon="check-square" title={filter === 'done' ? 'Aucune tâche terminée' : 'Rien ici'} text={filter === 'all' ? 'Touchez + pour ajouter une tâche.' : undefined} /> :
      shown.map((t, i) => <ListItem key={t.id} index={i}><Touch label={t.title} onPress={() => openTask(t)} style={{ backgroundColor: c.surface, borderRadius: 22, padding: 16, gap: 10, opacity: t.status === 'DONE' ? 0.7 : 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Pill text={`Priorité ${PRIORITY[t.priority].toLowerCase()}`} tone={PRIO_TONE[t.priority]} />
          {late(t) ? <Pill text="En retard" tone="danger" /> : t.status !== 'TODO' && <Pill text={STATUS[t.status]} tone={t.status === 'DONE' ? 'ok' : t.status === 'BLOCKED' ? 'warn' : 'accent'} dot={false} />}
        </View>
        <Text style={{ color: c.text, fontSize: 18, fontWeight: '700', textDecorationLine: t.status === 'DONE' ? 'line-through' : 'none' }} numberOfLines={2}>{t.title}</Text>
        {t.description ? <Text style={{ color: c.muted, fontSize: 13, lineHeight: 19 }} numberOfLines={2}>{t.description}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Icon name="calendar" size={13} color={c.muted} /><Text style={{ color: c.text2, fontSize: 12 }}>{t.dueDate ? `Échéance ${day(t.dueDate)}` : `Depuis ${day(t.workDate)}`}</Text></View>
          {t.startTime && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Icon name="clock" size={13} color={c.muted} /><Text style={{ color: c.text2, fontSize: 12 }}>{t.startTime} – {t.endTime}</Text></View>}
        </View>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row' }}><Text style={{ flex: 1, color: c.muted, fontSize: 12 }}>Progression</Text><Text style={{ color: c.text, fontSize: 12, fontWeight: '700' }}>{t.progress} %</Text></View>
          <Progress value={t.progress} tone={t.status === 'DONE' ? 'ok' : 'accent'} />
        </View>
      </Touch></ListItem>)}

    {/* Détail : progression, statut, note */}
    <Sheet visible={!!open} title="Détail de la tâche" onClose={() => setOpen(null)}>{open && <>
      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}><Pill text={`Priorité ${PRIORITY[open.priority].toLowerCase()}`} tone={PRIO_TONE[open.priority]} />{late(open) && <Pill text="En retard" tone="danger" />}</View>
        <Text style={{ color: c.text, fontSize: 20, fontWeight: '700' }}>{open.title}</Text>
        {open.description ? <Text style={{ color: c.text2, lineHeight: 20 }}>{open.description}</Text> : null}
        <Text style={{ color: c.muted, fontSize: 12 }}>Début {day(open.workDate)}{open.dueDate ? ` · échéance ${day(open.dueDate)}` : ' · sans échéance'}{open.startTime ? ` · ${open.startTime}–${open.endTime}` : ''}</Text>
      </Card>
      {open.status === 'CANCELLED' ? <Notice text="Tâche annulée" tone="neutral" /> : <>
        <Card style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ flex: 1, color: c.text, fontWeight: '700' }}>Progression</Text><Text style={{ color: c.accent, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{draft.progress} %</Text></View>
          <Progress value={draft.progress} height={10} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Moins 10 %" onPress={() => setDraft({ ...draft, progress: Math.max(0, draft.progress - 10) })} style={{ width: 48, height: 40, borderRadius: 20, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>−</Text></Pressable>
            <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between' }}>{[0, 25, 50, 75, 100].map((v) => <Pressable key={v} accessibilityRole="button" onPress={() => setDraft({ ...draft, progress: v, status: v === 0 ? 'TODO' : v === 100 ? draft.status : draft.status === 'TODO' ? 'DOING' : draft.status })} style={{ paddingHorizontal: 8, height: 40, justifyContent: 'center', borderRadius: 20, backgroundColor: draft.progress === v ? c.accentSoft : 'transparent' }}><Text style={{ color: draft.progress === v ? c.accentInk : c.text2, fontWeight: '700', fontSize: 13 }}>{v}</Text></Pressable>)}</View>
            <Pressable accessibilityRole="button" accessibilityLabel="Plus 10 %" onPress={() => setDraft({ ...draft, progress: Math.min(100, draft.progress + 10), status: draft.status === 'TODO' ? 'DOING' : draft.status })} style={{ width: 48, height: 40, borderRadius: 20, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>+</Text></Pressable>
          </View>
          <Chips items={(['TODO', 'DOING', 'BLOCKED'] as TaskStatus[]).map((s) => ({ id: s, label: STATUS[s] }))} value={draft.status} onChange={(status) => setDraft({ ...draft, status })} />
          <Input label="Note de progression (facultatif)" multiline maxLength={500} value={draft.note} onChangeText={(note) => setDraft({ ...draft, note })} placeholder="Ce qui a avancé, ce qui bloque…" style={{ minHeight: 80 }} />
        </Card>
        <ErrorText text={error} />
        <Button title="Enregistrer la progression" secondary feedback="confirm" disabled={busy || draft.progress === 100} onPress={() => saveProgress(open, draft.progress, draft.progress === 100 ? 'DONE' : draft.status)} />
        <Button title={open.status === 'DONE' ? 'Déjà terminée' : 'Marquer comme terminée'} icon="check-circle" feedback="confirm" disabled={busy || open.status === 'DONE'} onPress={() => saveProgress(open, 100, 'DONE')} />
      </>}
    </>}</Sheet>

    {/* Création */}
    <Sheet visible={creating} title="Nouvelle tâche" onClose={() => setCreating(false)}>
      <Input label="Titre" maxLength={160} value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="Préparer le rapport mensuel" />
      <Input label="Description (facultatif)" multiline maxLength={2000} value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} style={{ minHeight: 90 }} />
      <Text style={{ color: c.text2, fontSize: 13, fontWeight: '600' }}>Priorité</Text>
      <Chips items={(Object.keys(PRIORITY) as TaskPriority[]).map((p) => ({ id: p, label: PRIORITY[p] }))} value={form.priority} onChange={(priority) => setForm({ ...form, priority })} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Input label="Début (AAAA-MM-JJ)" icon="calendar" maxLength={10} keyboardType="numbers-and-punctuation" value={form.workDate} onChangeText={(v) => setForm({ ...form, workDate: v })} /></View>
        <View style={{ flex: 1 }}><Input label="Échéance (facultatif)" icon="calendar" maxLength={10} keyboardType="numbers-and-punctuation" value={form.dueDate} onChangeText={(v) => setForm({ ...form, dueDate: v })} placeholder="Sans échéance" /></View>
      </View>
      <Text style={{ color: c.text2, fontSize: 13, fontWeight: '600' }}>Créneau dans l’agenda (facultatif)</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Input label="De" icon="clock" maxLength={5} keyboardType="numbers-and-punctuation" placeholder="09:00" value={form.start} onChangeText={(v) => setForm({ ...form, start: v })} /></View>
        <View style={{ flex: 1 }}><Input label="À" icon="clock" maxLength={5} keyboardType="numbers-and-punctuation" placeholder="10:30" value={form.end} onChangeText={(v) => setForm({ ...form, end: v })} /></View>
      </View>
      {canAssign && people.length > 0 && <>
        <Text style={{ color: c.text2, fontSize: 13, fontWeight: '600' }}>Pour</Text>
        <Chips items={[{ id: String(user.id), label: 'Moi' }, ...people.filter((p) => p.id !== user.id).map((p) => ({ id: String(p.id), label: p.fullName }))]} value={String(form.assigneeId)} onChange={(v) => setForm({ ...form, assigneeId: Number(v) })} />
      </>}
      <ErrorText text={error} />
      <Button title="Ajouter la tâche" feedback="confirm" disabled={!form.title.trim()} onPress={create} />
    </Sheet>
  </Screen>;
}
