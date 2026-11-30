import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { ActivityReport, AgendaEvent, AgendaTask, AttendanceDay, Notification, NotificationList, PersonReport, Task, User } from '@kit-pulse/contracts';
import { api } from './api';
import { Button, Card, ErrorText, Label, ListItem, Loading, Screen, Title, useTheme } from './ui';
import { day, duration, isoDay, shiftDate, time } from './time';

function useLoader<T>(path: string) {
  const [value, setValue] = useState<T | null>(null), [error, setError] = useState('');
  const load = useCallback(async () => { try { const result = await api<T>('GET', path); setValue(result); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }, [path]);
  useEffect(() => { setValue(null); void load(); }, [load]);
  return { value, error, setError, load };
}
const status = { TODO: 'À faire', DOING: 'En cours', BLOCKED: 'Bloquée', DONE: 'Terminée', CANCELLED: 'Annulée' } as const;

export function Dashboard({ user }: { user: User }) {
  const today = isoDay(new Date()), privileged = user.role !== 'MEMBER';
  const { value, error, load } = useLoader<PersonReport | PersonReport[]>(privileged ? `/reports/team?from=${today}&to=${today}` : `/reports/me?from=${today}&to=${today}`);
  const reports = value ? Array.isArray(value) ? value : [value] : [];
  const expected = reports.reduce((n, r) => n + r.expectedDays, 0), present = reports.reduce((n, r) => n + r.presentDays, 0), late = reports.reduce((n, r) => n + r.lateJustified + r.lateUnjustified, 0), absent = reports.reduce((n, r) => n + r.absentUnjustified, 0);
  return <Screen onRefresh={load} title="Tableau de bord" subtitle={day(today)}><ErrorText text={error} />{!value ? <Loading /> : <><Card><Title>{privileged ? 'Présence de l’équipe' : 'Ma présence'}</Title><Label>{present} sur {expected} journée{expected > 1 ? 's' : ''} attendue{expected > 1 ? 's' : ''}</Label><Label>{late} retard{late > 1 ? 's' : ''} · {absent} absence{absent > 1 ? 's' : ''} non justifiée{absent > 1 ? 's' : ''}</Label></Card>{privileged && <Card><Title>Bilan par personne</Title>{reports.length ? reports.map((r) => <View key={r.userId}><Label>{r.fullName}</Label><Label muted>{r.presentDays} / {r.expectedDays} présence · {r.lateUnjustified} retard non justifié · {duration(r.overtimeMinutes)} heures sup</Label></View>) : <Label muted>Aucune personne active</Label>}</Card>}</>}</Screen>;
}

export function Tasks() {
  const c = useTheme(), [expanded, setExpanded] = useState<number | null>(null);
  const now = new Date(), from = `${now.getFullYear()}-01-01`, to = `${now.getFullYear()}-12-31`;
  const { value, error, setError, load } = useLoader<Task[]>(`/tasks/me?from=${from}&to=${to}`);
  const [drafts, setDrafts] = useState<Record<number, number>>({}), [busy, setBusy] = useState<number | null>(null);
  async function save(t: Task) { const progress = drafts[t.id] ?? t.progress; setBusy(t.id); setError(''); try { await api('POST', `/tasks/${t.id}/progress`, { progress, status: progress === 100 ? 'DONE' : progress > 0 ? 'DOING' : 'TODO', note: null }); setDrafts((old) => { const next = { ...old }; delete next[t.id]; return next; }); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); } finally { setBusy(null); } }
  return <Screen title="Mes tâches" subtitle="Progression de votre travail" onRefresh={load}><ErrorText text={error} />{!value ? <Loading /> : value.length === 0 ? <Label muted>Aucune tâche pour cette période</Label> : <Card>{value.map((t, index) => { const n = drafts[t.id] ?? t.progress; return <ListItem key={t.id} index={index}><Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === t.id }} onPress={() => setExpanded(expanded === t.id ? null : t.id)} style={{ minHeight: 56, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ flex: 1, gap: 4 }}><Text style={{ color: c.text, fontWeight: '600' }}>{t.title}</Text><Text style={{ color: c.muted, fontSize: 14 }}>{day(t.workDate)}{t.dueDate ? ` · échéance ${day(t.dueDate)}` : ''}</Text></View><Text style={{ color: c.muted, fontSize: 12 }}>{status[t.status]} · {n} %</Text></Pressable>{expanded === t.id && <View style={{ gap: 8, paddingBottom: 16 }}>{t.description && <Label>{t.description}</Label>}<View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Button title="− 10 %" secondary disabled={t.status === 'CANCELLED' || busy !== null || n <= 0} onPress={() => setDrafts({ ...drafts, [t.id]: Math.max(0, n - 10) })} /></View><View style={{ flex: 1 }}><Button title="+ 10 %" secondary disabled={t.status === 'CANCELLED' || busy !== null || n >= 100} onPress={() => setDrafts({ ...drafts, [t.id]: Math.min(100, n + 10) })} /></View></View>{drafts[t.id] !== undefined && <Button title={busy === t.id ? 'Enregistrement…' : 'Enregistrer la progression'} disabled={busy !== null} onPress={() => void save(t)} />}</View>}</ListItem>; })}</Card>}</Screen>;
}

export function Agenda({ user }: { user: User }) {
  const c = useTheme();
  const [anchor, setAnchor] = useState(() => new Date()), [mode, setMode] = useState<'day' | 'week'>('week');
  const wd = anchor.getDay() || 7, fromDate = mode === 'week' ? shiftDate(anchor, 1 - wd) : anchor, toDate = mode === 'week' ? shiftDate(fromDate, 6) : anchor;
  const from = isoDay(fromDate), to = isoDay(toDate);
  const [events, setEvents] = useState<AgendaEvent[] | null>(null), [tasks, setTasks] = useState<AgendaTask[]>([]), [error, setError] = useState('');
  const load = useCallback(async () => { try { const p = user.role === 'ADMIN' ? '/agenda' : '/agenda/me'; const rows = await api<AgendaEvent[]>('GET', `${p}?from=${from}&to=${to}`); setEvents(rows); if (user.role !== 'ADMIN') setTasks(await api<AgendaTask[]>('GET', `/agenda/tasks?from=${from}&to=${to}`)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); } }, [from, to, user.role]);
  useEffect(() => { setEvents(null); void load(); }, [load]);
  const dates = Array.from({ length: mode === 'week' ? 7 : 1 }, (_, i) => isoDay(shiftDate(fromDate, i)));
  return <Screen onRefresh={load} title="Agenda" subtitle={mode === 'week' ? `${day(from)} – ${day(to)}` : day(from)}><View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Button title="Jour" secondary={mode !== 'day'} onPress={() => setMode('day')} /></View><View style={{ flex: 1 }}><Button title="Semaine" secondary={mode !== 'week'} onPress={() => setMode('week')} /></View></View><View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Button title="Précédent" secondary onPress={() => setAnchor(shiftDate(anchor, mode === 'week' ? -7 : -1))} /></View><View style={{ flex: 1 }}><Button title="Aujourd’hui" secondary onPress={() => setAnchor(new Date())} /></View><View style={{ flex: 1 }}><Button title="Suivant" secondary onPress={() => setAnchor(shiftDate(anchor, mode === 'week' ? 7 : 1))} /></View></View><ErrorText text={error} />{events === null ? <Loading /> : <Card>{dates.map((date, index) => { const daily = events.filter((e) => isoDay(new Date(e.startsAt)) === date), dailyTasks = tasks.filter((t) => t.workDate <= date && t.until >= date); return <ListItem key={date} index={index}><View style={{ minHeight: 48, paddingVertical: 8, gap: 8 }}><View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ flex: 1, color: c.text, fontWeight: '600' }}>{day(date)}</Text>{!daily.length && !dailyTasks.length && <Text style={{ color: c.muted, fontSize: 12 }}>Rien de prévu</Text>}</View>{daily.map((e) => <View key={`e${e.id}`} style={{ flexDirection: 'row', gap: 8 }}><Text style={{ flex: 1, color: c.text }}>{e.title}{e.location ? ` · ${e.location}` : ''}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{time(e.startsAt)}–{time(e.endsAt)}</Text></View>)}{dailyTasks.map((t) => <View key={`t${t.id}`} style={{ flexDirection: 'row', gap: 8 }}><Text style={{ flex: 1, color: c.text }}>{t.title}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{t.progress} %</Text></View>)}</View></ListItem>; })}</Card>}</Screen>;
}

export function Activity() {
  const end = new Date(), start = new Date(end.getFullYear(), end.getMonth(), 1), from = isoDay(start), to = isoDay(end);
  const { value, error, load } = useLoader<ActivityReport>(`/reports/activity?from=${from}&to=${to}`);
  return <Screen onRefresh={load} title="Récap d’activité" subtitle={`${day(from)} – ${day(to)}`}><ErrorText text={error} />{!value ? <Loading /> : <><Card><Title>Ma présence</Title><Label>{value.attendance.presentDays} / {value.attendance.expectedDays} jours présents</Label><Label>{duration(value.attendance.workedMinutes)} de présence · {duration(value.attendance.overtimeMinutes)} d’heures sup</Label><Label>{value.attendance.lateDays} retards · {value.attendance.absentDays} absences · {value.attendance.leaveDays} jours de congé</Label></Card><Card><Title>Tâches terminées · {value.done.length}</Title>{value.done.length ? value.done.map((t) => <Label key={t.id}>{t.title}</Label>) : <Label muted>Aucune tâche terminée</Label>}</Card><Card><Title>Tâches en cours · {value.open.length}</Title>{value.open.length ? value.open.map((t) => <Label key={t.id}>{t.title} · {t.progress} %</Label>) : <Label muted>Aucune tâche en cours</Label>}</Card><Card><Title>Événements · {value.events.length}</Title>{value.events.length ? value.events.map((e) => <Label key={e.id}>{day(isoDay(new Date(e.startsAt)))} · {time(e.startsAt)} · {e.title}</Label>) : <Label muted>Aucun événement</Label>}</Card></>}</Screen>;
}

export function PresenceHistory({ team = false }: { team?: boolean }) {
  const c = useTheme();
  const now = new Date(), from = `${now.getFullYear()}-01-01`, to = isoDay(now);
  const { value, error, load } = useLoader<AttendanceDay[]>(`/attendance${team ? '' : '/me'}?from=${from}&to=${to}`);
  return <Screen title={team ? 'Présences de l’équipe' : 'Mes présences'} subtitle="Journées de l’année" onRefresh={load}><ErrorText text={error} />{!value ? <Loading /> : !value.length ? <Label muted>Aucune journée pour cette période</Label> : <Card>{[...value].reverse().map((d, index) => <ListItem key={`${d.userId}-${d.workDate}`} index={index}><View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ flex: 1 }}><Text style={{ color: c.text }}>{day(d.workDate)}{team ? ` · compte #${d.userId}` : ''}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{d.firstIn ? time(d.firstIn) : ''}{d.lastOut ? ` → ${time(d.lastOut)}` : d.missingOut ? ' · sortie oubliée' : ''}{d.arrivalPending ? ' · à valider' : ''}{d.minutesEarly + d.minutesAfter > 0 ? ` · ${duration(d.minutesEarly + d.minutesAfter)} à valider` : ''}</Text></View><Text style={{ color: c.muted, fontSize: 12 }}>{d.status === 'PRESENT' ? 'Présent' : d.status === 'LATE' ? `Retard ${d.minutesLate} min` : d.status === 'ABSENT' ? 'Absent' : d.status === 'LEAVE' ? 'En congé' : d.status === 'HOLIDAY' ? 'Férié' : d.status === 'OFF' ? 'Non travaillé' : 'À venir'}</Text></View></ListItem>)}</Card>}</Screen>;
}

export function Notifications({ onNavigate, onUnread }: { onNavigate: (link: string) => void; onUnread: (n: number) => void }) {
  const c = useTheme();
  const { value, error, setError, load } = useLoader<NotificationList>('/notifications');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (value) onUnread(value.unread); }, [value, onUnread]);
  async function read(n: Notification) { setBusy(true); try { if (!n.readAt) await api('POST', `/notifications/${n.id}/read`); await load(); if (n.link) onNavigate(n.link); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { setBusy(false); } }
  async function all() { setBusy(true); try { await api('POST', '/notifications/read-all'); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { setBusy(false); } }
  return <Screen title="Notifications" subtitle={value ? `${value.unread} non lues` : undefined} onRefresh={load}><Button title="Tout marquer comme lu" secondary disabled={busy || !value?.unread} onPress={() => void all()} /><ErrorText text={error} />{!value ? <Loading /> : !value.items.length ? <Label muted>Aucune notification</Label> : <Card>{value.items.map((n, index) => <ListItem key={n.id} index={index}><Pressable accessibilityRole="button" disabled={busy || (!!n.readAt && !n.link)} onPress={() => void read(n)} style={{ minHeight: 64, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ flex: 1, gap: 4 }}><Text style={{ color: c.text, fontWeight: n.readAt ? '400' : '600' }}>{n.title}</Text>{n.body && <Text style={{ color: c.muted, fontSize: 14 }}>{n.body}</Text>}<Text style={{ color: c.muted, fontSize: 12 }}>{new Date(n.createdAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short', hour12: false })}</Text></View>{!n.readAt && <View accessibilityLabel="Non lue" style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} />}</Pressable></ListItem>)}</Card>}</Screen>;
}

export function confirmAction(title: string, message: string, action: () => void, danger = false) { Alert.alert(title, message, [{ text: 'Annuler', style: 'cancel' }, { text: 'Confirmer', style: danger ? 'destructive' : 'default', onPress: action }]); }
