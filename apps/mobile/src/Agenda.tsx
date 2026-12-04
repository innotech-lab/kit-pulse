// Agenda : carte calendrier (deux semaines), frise horaire du jour choisi, tâches du jour.
// Mêmes fonctions que le web : créer, modifier, supprimer un événement ; RH/admin/coordination voient l'agenda d'une personne.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { siteDay, siteInstant, siteLocalNow, siteMinutes, type AgendaEvent, type AgendaTask, type DirectoryEntry, type EventKind, type User } from '@kit-pulse/contracts';
import { api } from './api';
import { ask } from './feedback';
import { Icon } from './icons';
import { Button, Chips, Empty, ErrorText, Input, ListItem, Loading, Notice, Pill, Screen, Sheet, Touch, useTheme } from './ui';
import { isoDay, shiftDate, time } from './time';

const KIND: Record<EventKind, string> = { MEETING: 'Réunion', FIELD: 'Terrain', FOCUS: 'Travail concentré', OTHER: 'Autre' };
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const mondayOf = (d: Date) => shiftDate(d, -((d.getDay() + 6) % 7));
type Item = { id: string; title: string; start: number; end: number; sub: string | null; tag: string; event?: AgendaEvent; task?: AgendaTask };
type Form = { title: string; kind: EventKind; date: string; start: string; end: string; location: string };

export function Agenda({ user }: { user: User }) {
  const c = useTheme();
  const canSeeTeam = user.role === 'ADMIN' || user.role === 'HR' || user.role === 'COORDINATOR', teamOnly = user.role === 'ADMIN';
  const [selected, setSelected] = useState(() => siteDay());
  const [person, setPerson] = useState(''), [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [events, setEvents] = useState<AgendaEvent[] | null>(null), [tasks, setTasks] = useState<AgendaTask[]>([]);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form | null>(null), [editing, setEditing] = useState<AgendaEvent | null>(null);
  const [now, setNow] = useState(() => siteLocalNow());
  useEffect(() => { const t = setInterval(() => setNow(siteLocalNow()), 30_000); return () => clearInterval(t); }, []);

  const monday = mondayOf(new Date(`${selected}T12:00:00`));
  const days = Array.from({ length: 14 }, (_, i) => isoDay(shiftDate(monday, i)));
  const from = days[0]!, to = days[13]!;
  const load = useCallback(async () => {
    if (teamOnly && !person) return;
    const q = `?from=${from}&to=${to}${person ? `&userId=${person}` : ''}`;
    try {
      const [ev, ts] = await Promise.all([api<AgendaEvent[]>('GET', `/agenda${person ? '' : '/me'}${q}`), api<AgendaTask[]>('GET', `/agenda/tasks${q}`).catch(() => [])]);
      setEvents(ev); setTasks(ts); setError('');
    } catch (e) { setEvents([]); setError(e instanceof Error ? e.message : 'Chargement impossible'); }
  }, [from, to, person, teamOnly]);
  useEffect(() => { setEvents(null); void load(); }, [load]);
  useEffect(() => { if (canSeeTeam) api<DirectoryEntry[]>('GET', '/users/directory').then((d) => { setDirectory(d); if (teamOnly) setPerson((p) => p || String(d.find((x) => x.id !== user.id)?.id ?? '')); }).catch(() => {}); }, [canSeeTeam, teamOnly, user.id]);

  const busyDays = useMemo(() => new Set([...(events ?? []).map((e) => siteDay(e.startsAt)), ...tasks.filter((t) => t.startTime).flatMap((t) => days.filter((d) => t.workDate <= d && d <= t.until))]), [events, tasks, from]);
  const dayTasks = tasks.filter((t) => !t.startTime && t.workDate <= selected && selected <= t.until);
  const items: Item[] = useMemo(() => [
    ...(events ?? []).filter((e) => siteDay(e.startsAt) === selected).map((e) => { return { id: `e${e.id}`, title: e.title, start: Math.floor(siteMinutes(e.startsAt)), end: Math.floor(siteMinutes(e.endsAt)), sub: e.location, tag: KIND[e.kind], event: e }; }),
    ...tasks.filter((t) => t.startTime && t.endTime && t.workDate <= selected && selected <= t.until).map((t) => ({ id: `t${t.id}`, title: t.title, start: toMin(t.startTime!), end: toMin(t.endTime!), sub: `${t.progress} %`, tag: 'Tâche', task: t })),
  ].sort((a, b) => a.start - b.start), [events, tasks, selected]);
  const today = isoDay(now), nowMin = now.getHours() * 60 + now.getMinutes();
  const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const monthLabel = new Date(`${selected}T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  function openNew() { setEditing(null); setError(''); setForm({ title: '', kind: 'MEETING', date: selected, start: '09:00', end: '10:00', location: '' }); }
  function openEvent(e: AgendaEvent) { setEditing(e); setError(''); setForm({ title: e.title, kind: e.kind, date: siteDay(e.startsAt), start: time(e.startsAt), end: time(e.endsAt), location: e.location ?? '' }); }
  async function save() {
    if (!form) return false;
    if (!hhmm.test(form.start) || !hhmm.test(form.end) || !/^\d{4}-\d{2}-\d{2}$/.test(form.date)) { setError('Date ou heures invalides (AAAA-MM-JJ, HH:MM).'); return false; }
    // Heure de Bujumbura saisie → instant exact, quel que soit le fuseau du téléphone.
    const starts = siteInstant(form.date, form.start), ends = siteInstant(form.date, form.end);
    if (!(ends > starts)) { setError('L’heure de fin doit suivre l’heure de début.'); return false; }
    setBusy(true); setError('');
    const body = { title: form.title.trim(), kind: form.kind, startsAt: starts.toISOString(), endsAt: ends.toISOString(), location: form.location.trim() || null, taskId: editing?.taskId ?? null, ...(!editing && person ? { userId: Number(person) } : {}) };
    try { await api(editing ? 'PATCH' : 'POST', editing ? `/agenda/${editing.id}` : '/agenda', body); const wasEditing = !!editing, date = form.date; return () => { setForm(null); setEditing(null); setSelected(date); setMessage(wasEditing ? 'Événement modifié' : 'Événement ajouté'); void load(); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); return false; } finally { setBusy(false); }
  }
  async function remove() {
    if (!editing || !(await ask('Supprimer cet événement ?', `« ${editing.title} » disparaîtra de l’agenda.`, 'Supprimer', true))) return false;
    setBusy(true);
    try { await api('DELETE', `/agenda/${editing.id}`); return () => { setForm(null); setEditing(null); setMessage('Événement supprimé'); void load(); }; }
    catch (e) { setError(e instanceof Error ? e.message : 'Suppression impossible'); return false; } finally { setBusy(false); }
  }

  return <Screen title="Agenda" onRefresh={load} right={<Touch label="Ajouter un événement" onPress={openNew} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', shadowColor: c.accent, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}><Text style={{ color: '#fff', fontSize: 26, fontWeight: '500', marginTop: -2 }}>+</Text></Touch>}>
    {canSeeTeam && directory.length > 0 && <Chips items={[...(teamOnly ? [] : [{ id: '', label: 'Moi' }]), ...directory.filter((d) => d.id !== user.id).map((d) => ({ id: String(d.id), label: d.fullName }))]} value={person} onChange={setPerson} />}

    {/* Carte calendrier : mois + deux semaines */}
    <View style={{ backgroundColor: c.surface, borderRadius: 26, padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '700' }}>{selected === today ? 'Aujourd’hui' : 'Date choisie'}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: c.line, borderRadius: 999 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Semaines précédentes" onPress={() => setSelected(isoDay(shiftDate(new Date(`${selected}T12:00:00`), -14)))} style={{ padding: 8 }}><Icon name="chevron-left" size={16} color={c.text2} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Revenir à aujourd’hui" onPress={() => setSelected(today)}><Text style={{ color: c.text, fontWeight: '700', fontSize: 13, textTransform: 'capitalize' }}>{monthLabel}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Semaines suivantes" onPress={() => setSelected(isoDay(shiftDate(new Date(`${selected}T12:00:00`), 14)))} style={{ padding: 8 }}><Icon name="chevron-right" size={16} color={c.text2} /></Pressable>
        </View>
      </View>
      {[0, 1].map((w) => <View key={w} style={{ flexDirection: 'row' }}>{days.slice(w * 7, w * 7 + 7).map((d) => {
        const on = d === selected, isToday = d === today, date = new Date(`${d}T12:00:00`);
        return <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setSelected(d)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 22, backgroundColor: on ? c.accent : 'transparent', gap: 4 }}>
          {w === 0 && <Text style={{ color: on ? 'rgba(255,255,255,0.85)' : c.muted, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' }}>{date.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</Text>}
          <Text style={{ color: on ? '#fff' : isToday ? c.accent : c.text, fontSize: 17, fontWeight: on || isToday ? '800' : '600' }}>{date.getDate()}</Text>
          <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: busyDays.has(d) ? (on ? '#fff' : c.accent) : 'transparent' }} />
        </Pressable>;
      })}</View>)}
    </View>

    <ErrorText text={form ? '' : error} /><Notice text={message} />
    <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
      <Text style={{ flex: 1, color: c.text, fontSize: 20, fontWeight: '700', textTransform: 'capitalize' }}>{new Date(`${selected}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
      <Text style={{ color: c.muted, fontSize: 13 }}>{items.length} créneau{items.length > 1 ? 'x' : ''}</Text>
    </View>

    {/* Tâches du jour sans horaire */}
    {dayTasks.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{dayTasks.map((t) => <View key={t.id} style={{ backgroundColor: c.surface, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, gap: 6, minWidth: 150, maxWidth: 220 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="check-square" size={14} color={c.text2} /><Text style={{ color: c.text, fontWeight: '600', fontSize: 13, flex: 1 }} numberOfLines={1}>{t.title}</Text></View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: c.sunken }}><View style={{ height: 4, borderRadius: 2, width: `${t.progress}%`, backgroundColor: t.late ? c.danger : c.accent }} /></View>
    </View>)}</ScrollView>}

    {/* Frise horaire */}
    {events === null ? <Loading rows={3} /> : !items.length ? <Empty icon="calendar" title="Journée libre" text="Touchez + pour ajouter un événement." /> :
      <View>{items.map((it, i) => {
        const past = selected < today || (selected === today && it.end <= nowMin), live = selected === today && it.start <= nowMin && nowMin < it.end, last = i === items.length - 1;
        return <ListItem key={it.id} index={i}><Pressable accessibilityRole="button" disabled={!it.event} onPress={() => it.event && openEvent(it.event)} style={{ flexDirection: 'row', opacity: past ? 0.45 : 1 }}>
          <View style={{ width: 52, paddingTop: 2 }}><Text style={{ color: live ? c.text : c.muted, fontSize: 13, fontWeight: live ? '800' : '600', fontVariant: ['tabular-nums'] }}>{hm(it.start)}</Text></View>
          <View style={{ width: 30, alignItems: 'center' }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: live ? c.accent : past ? c.text2 : c.line, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
              {past ? <Icon name="check-circle" size={13} color={c.text2} /> : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: live ? c.accent : c.sunken }} />}
            </View>
            {!last && <View style={{ flex: 1, width: 2, backgroundColor: c.line, minHeight: 40 }} />}
          </View>
          <View style={{ flex: 1, paddingBottom: 22, paddingLeft: 8 }}>
            {live && <View pointerEvents="none" style={{ position: 'absolute', left: -96, right: -8, top: -6, bottom: 10, backgroundColor: c.accentSoft, borderRadius: 16 }} />}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '700' }} numberOfLines={2}>{it.title}</Text>{live ? <Pill text="En cours" tone="accent" /> : <Pill text={it.tag} dot={false} />}</View>
            {it.sub ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}><Icon name={it.task ? 'check-square' : 'pin'} size={13} color={c.muted} /><Text style={{ color: c.text2, fontSize: 13 }}>{it.sub}</Text></View> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}><Icon name="clock" size={13} color={c.muted} /><Text style={{ color: c.text2, fontSize: 13, fontVariant: ['tabular-nums'] }}>{hm(it.start)} – {hm(it.end)}</Text></View>
          </View>
        </Pressable></ListItem>;
      })}</View>}

    {/* Créer / modifier */}
    <Sheet visible={!!form} title={editing ? 'Modifier l’événement' : 'Nouvel événement'} onClose={() => { setForm(null); setEditing(null); }}>{form && <>
      <Input label="Titre" maxLength={160} value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="Réunion d’équipe" />
      <Text style={{ color: c.text2, fontSize: 13, fontWeight: '600' }}>Type</Text>
      <Chips items={(Object.keys(KIND) as EventKind[]).map((k) => ({ id: k, label: KIND[k] }))} value={form.kind} onChange={(kind) => setForm({ ...form, kind })} />
      <Input label="Date (AAAA-MM-JJ)" icon="calendar" maxLength={10} keyboardType="numbers-and-punctuation" value={form.date} onChangeText={(v) => setForm({ ...form, date: v })} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Input label="Début" icon="clock" maxLength={5} keyboardType="numbers-and-punctuation" value={form.start} onChangeText={(v) => setForm({ ...form, start: v })} /></View>
        <View style={{ flex: 1 }}><Input label="Fin" icon="clock" maxLength={5} keyboardType="numbers-and-punctuation" value={form.end} onChangeText={(v) => setForm({ ...form, end: v })} /></View>
      </View>
      <Input label="Lieu (facultatif)" maxLength={160} value={form.location} onChangeText={(v) => setForm({ ...form, location: v })} placeholder="Salle de réunion" />
      <ErrorText text={error} />
      <Button title="Enregistrer" feedback="confirm" disabled={busy || !form.title.trim()} onPress={save} />
      {editing && <Button title="Supprimer" secondary feedback="delete" disabled={busy} onPress={remove} />}
    </>}</Sheet>
  </Screen>;
}
