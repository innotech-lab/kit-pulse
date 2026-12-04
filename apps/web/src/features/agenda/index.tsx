// Alain. Agenda (WEB-AGD-001) : semaine sur un ecran, clic sur un creneau = creation pre-remplie, edition en superposition.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { siteDay, siteInstant, siteLocalNow, siteMinutes, siteTime, type AgendaEvent, type AgendaTask, type DirectoryEntry, type EventKind, type TaskStatus } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import type { Feature } from '../../core/feature.ts';
import { useSession } from '../../core/session.tsx';
import { Button, Field, TimeField, Icon, IconButton, Modal, Notice, Page, SelectField, Tag, useConfirm, useAutoRefresh } from '../../ui/components.tsx';

const TASK_STATUS: Record<TaskStatus, string> = { TODO: 'À faire', DOING: 'En cours', BLOCKED: 'Bloquée', DONE: 'Terminée', CANCELLED: 'Annulée' };
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const frDay = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('fr', { weekday: 'long', day: 'numeric', month: 'long' });
/** Une tache est-elle affichee ce jour-la (du debut jusqu'a l'echeance ou jusqu'a ce qu'elle soit terminee) ? */
const onDay = (t: AgendaTask, day: string) => t.workDate <= day && day <= t.until;
/** Avec un creneau : le jour prevu (ou chaque jour jusqu'a l'echeance), pas tous les jours. */
const slotOnDay = (t: AgendaTask, day: string) => t.workDate <= day && day <= (t.dueDate ?? t.workDate);

const START = 7 * 60, END = 18 * 60, SPAN = END - START;
const KINDS: Record<EventKind, string> = { MEETING: 'Réunion', FIELD: 'Terrain', FOCUS: 'Travail concentré', OTHER: 'Autre' };
const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monday = (d: Date) => { const n = new Date(d.getFullYear(), d.getMonth(), d.getDate()); n.setDate(n.getDate() - ((n.getDay() + 6) % 7)); return n; };
const shift = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const minOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const hm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
/** Jour et heure d'un instant, à Bujumbura (jamais le fuseau du PC). */
const local = (iso: string) => ({ date: siteDay(iso), time: siteTime(iso) });
const minAt = (iso: string) => Math.floor(siteMinutes(iso));

interface Form { title: string; kind: EventKind; date: string; start: string; end: string; location: string }
const fresh = (date: string, startMin: number): Form => ({ title: '', kind: 'MEETING', date, start: hm(startMin), end: hm(Math.min(END, startMin + 60)), location: '' });

function useNowMinute() {
  // Heure du serveur, à Bujumbura, en champs locaux pour les calculs de calendrier.
  const [now, setNow] = useState(() => siteLocalNow());
  useEffect(() => { const t = setInterval(() => setNow(siteLocalNow()), 60_000); return () => clearInterval(t); }, []);
  return now;
}

function AgendaPage() {
  const { user } = useSession();
  const canSeeTeam = !!user && user.role !== 'MEMBER';
  /** L'administration ne pointe pas et n'a pas d'agenda personnel : vue equipe uniquement. */
  const teamOnly = user?.role === 'ADMIN';
  const now = useNowMinute();
  const [week, setWeek] = useState(() => monday(siteLocalNow()));
  const [person, setPerson] = useState('');
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [events, setEvents] = useState<AgendaEvent[] | null>(null);
  const [tasks, setTasks] = useState<AgendaTask[]>([]);
  const [task, setTask] = useState<AgendaTask | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<AgendaEvent | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const { confirm, dialog } = useConfirm();

  const days = useMemo(() => Array.from({ length: 5 }, (_, i) => shift(week, i)), [week]);
  const from = dateKey(days[0]!), to = dateKey(days[4]!);
  const today = dateKey(now);
  const who = person ? directory.find((d) => String(d.id) === person)?.fullName : null;

  const load = useCallback(() => {
    setError('');
    api<AgendaTask[]>('GET', `/agenda/tasks?from=${from}&to=${to}${person ? `&userId=${person}` : ''}`).then(setTasks).catch(() => setTasks([]));
    return api<AgendaEvent[]>('GET', `/agenda${person ? '' : '/me'}?from=${from}&to=${to}${person ? `&userId=${person}` : ''}`)
      .then(setEvents).catch((e: Error) => { setEvents([]); setError(e.message); });
  }, [from, to, person]);
  useEffect(() => { setEvents(null); void load(); }, [load]);
  useAutoRefresh(load);
  useEffect(() => { if (canSeeTeam) api<DirectoryEntry[]>('GET', '/users/directory').then((d) => { setDirectory(d); if (teamOnly) setPerson((p) => p || String(d.find((x) => x.id !== user?.id)?.id ?? '')); }).catch(() => {}); }, [canSeeTeam, teamOnly, user?.id]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 3000); return () => clearTimeout(t); }, [notice]);

  function openSlot(date: string, startMin: number) { setEditing(null); setForm(fresh(date, startMin)); }
  function openEvent(e: AgendaEvent) { const s = local(e.startsAt), en = local(e.endsAt); setEditing(e); setForm({ title: e.title, kind: e.kind, date: s.date, start: s.time, end: en.time, location: e.location ?? '' }); }
  const close = () => { setForm(null); setEditing(null); };

  async function save(ev: FormEvent) {
    ev.preventDefault(); if (!form) return;
    // Heure de Bujumbura saisie → instant exact, quel que soit le fuseau du PC.
    const starts = siteInstant(form.date, form.start), ends = siteInstant(form.date, form.end);
    if (!(ends > starts)) { setError('L’heure de fin doit suivre l’heure de début'); return; }
    setSaving(true); setError('');
    const body = { title: form.title, kind: form.kind, startsAt: starts.toISOString(), endsAt: ends.toISOString(), location: form.location.trim() || null, taskId: editing?.taskId ?? null, ...(!editing && person ? { userId: Number(person) } : {}) };
    try {
      await api(editing ? 'PATCH' : 'POST', editing ? `/agenda/${editing.id}` : '/agenda', { body });
      close(); setNotice(editing ? 'Événement modifié' : 'Événement ajouté'); await load();
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  }
  async function remove() {
    if (!editing) return;
    if (!(await confirm({ title: 'Supprimer cet événement ?', message: `« ${editing.title} » disparaîtra de l’agenda.`, confirmLabel: 'Supprimer', danger: true }))) return;
    setSaving(true);
    try { await api('DELETE', `/agenda/${editing.id}`); close(); setNotice('Événement supprimé'); await load(); }
    catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  }

  const hours = Array.from({ length: (END - START) / 60 }, (_, i) => START + i * 60);
  const nowMin = minOf(now);
  const range = `${days[0]!.toLocaleDateString('fr', { day: 'numeric', month: 'long' })} – ${days[4]!.toLocaleDateString('fr', { day: 'numeric', month: 'long', year: 'numeric' })}`;

  return <Page title="Agenda" meta={`${who ? `Agenda de ${who}` : 'Mon agenda'} · ${range}`}
    actions={<>
      <div className="week-nav">
        <IconButton icon="chevronLeft" label="Semaine précédente" onClick={() => setWeek(shift(week, -7))} />
        <Button variant="secondary" size="sm" onClick={() => setWeek(monday(siteLocalNow()))}>Aujourd’hui</Button>
        <IconButton icon="chevronRight" label="Semaine suivante" onClick={() => setWeek(shift(week, 7))} />
      </div>
      {canSeeTeam && <select className="compact-select" aria-label="Agenda de" value={person} onChange={(e) => setPerson(e.target.value)}>
        {!teamOnly && <option value="">Mon agenda</option>}{directory.filter((d) => d.id !== user?.id).map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
      </select>}
      <Button icon="plus" onClick={() => openSlot(dateKey(days.find((d) => dateKey(d) === today) ?? days[0]!), Math.max(START, Math.min(END - 60, Math.ceil(nowMin / 30) * 30)))}>Nouvel événement</Button>
    </>}>
    {error && !form && <Notice tone="danger">{error}</Notice>}
    {notice && <Notice tone="ok">{notice}</Notice>}

    <section className="card cal" aria-busy={events === null}>
      <div className="cal-head">
        <span />
        {days.map((d) => <div key={dateKey(d)} className={`cal-day${dateKey(d) === today ? ' is-today' : ''}`}>
          <span>{d.toLocaleDateString('fr', { weekday: 'short' }).replace('.', '')}</span><strong>{d.getDate()}</strong>
        </div>)}
      </div>
      <div className="cal-tasks">
        <span className="cal-tasks-label">Tâches</span>
        {days.map((d) => { const key = dateKey(d); const list = tasks.filter((t) => !t.startTime && onDay(t, key)); return <div key={key} className={`cal-tasks-day${key === today ? ' is-today' : ''}`}>
          {list.slice(0, 3).map((t) => <button key={t.id} type="button" className={`cal-task is-${t.status.toLowerCase()}${t.late ? ' is-late' : ''}`} onClick={() => setTask(t)} title={t.title}>
            <Icon name={t.status === 'DONE' ? 'tasks' : 'square'} size={12} /><span>{t.title}</span>{t.openEnded && key === t.until && <em aria-label="sans échéance">→</em>}
          </button>)}
          {list.length > 3 && <button type="button" className="cal-task-more" onClick={() => setTask(list[3]!)}>+{list.length - 3} autre{list.length > 4 ? 's' : ''}</button>}
        </div>; })}
      </div>
      <div className="cal-body">
        <div className="cal-hours">{hours.map((h) => <span key={h} style={{ top: `${((h - START) / SPAN) * 100}%` }}>{hm(h)}</span>)}</div>
        {days.map((d) => { const key = dateKey(d); const mine = (events ?? []).filter((e) => local(e.startsAt).date === key); return <div key={key} className={`cal-col${key === today ? ' is-today' : ''}`}>
          {Array.from({ length: SPAN / 30 }, (_, i) => START + i * 30).map((m) => <button key={m} type="button" className="cal-slot" aria-label={`Ajouter un événement le ${d.toLocaleDateString('fr', { weekday: 'long', day: 'numeric' })} à ${hm(m)}`} onClick={() => openSlot(key, m)}><span>{hm(m)}</span></button>)}
          {mine.map((e) => { const s = Math.max(START, minAt(e.startsAt)); const en = Math.min(END, local(e.endsAt).date === key ? minAt(e.endsAt) : END); if (en <= s) return null; const short = en - s < 45; return <button key={e.id} type="button" className={`cal-event kind-${e.kind.toLowerCase()}${short ? ' is-short' : ''}`} style={{ top: `${((s - START) / SPAN) * 100}%`, height: `${((en - s) / SPAN) * 100}%` }} onClick={() => openEvent(e)}>
            <strong>{e.title}</strong><span><b className="cal-kind">{KINDS[e.kind]}</b> <span className="mono">{hm(s)}–{hm(en)}</span>{e.location ? ` · ${e.location}` : ''}</span>
          </button>; })}
          {tasks.filter((t) => t.startTime && t.endTime && slotOnDay(t, key)).map((t) => { const s = Math.max(START, toMin(t.startTime!)); const en = Math.min(END, toMin(t.endTime!)); if (en <= s) return null; return <button key={`t${t.id}`} type="button" className={`cal-event kind-task is-${t.status.toLowerCase()}${en - s < 45 ? ' is-short' : ''}`} style={{ top: `${((s - START) / SPAN) * 100}%`, height: `${((en - s) / SPAN) * 100}%` }} onClick={() => setTask(t)}>
            <strong><Icon name={t.status === 'DONE' ? 'tasks' : 'square'} size={13} /> {t.title}</strong><span>Tâche · <span className="mono">{t.startTime}–{t.endTime} · {t.progress} %</span></span>
            <i className="cal-task-bar" style={{ width: `${t.progress}%` }} />
          </button>; })}
          {key === today && nowMin >= START && nowMin <= END && <span className="cal-now" style={{ top: `${((nowMin - START) / SPAN) * 100}%` }} />}
        </div>; })}
      </div>
      <p className="cal-hint"><span className="cal-legend"><span className="cal-legend-event" />Événement de l’agenda</span><span className="cal-legend"><span className="cal-legend-task"><Icon name="square" size={11} /></span>Tâche (depuis Mes tâches)</span><span>{events === null ? 'Chargement de la semaine…' : 'Cliquez sur un créneau libre pour ajouter un événement'}</span></p>
    </section>

    <Modal open={!!form} dismissible={false} onClose={close} title={editing ? 'Modifier l’événement' : 'Nouvel événement'}
      meta={form ? new Date(`${form.date}T12:00`).toLocaleDateString('fr', { weekday: 'long', day: 'numeric', month: 'long' }) + (who ? ` · agenda de ${who}` : '') : undefined}
      footer={<>
        {editing && <Button variant="ghost" icon="trash" disabled={saving} onClick={() => void remove()} className="push-left">Supprimer</Button>}
        <Button variant="secondary" onClick={close}>Annuler</Button>
        <Button type="submit" form="event-form" disabled={saving || !form?.title.trim()}>{saving ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Ajouter à l’agenda'}</Button>
      </>}>
      {form && <form id="event-form" onSubmit={(e) => void save(e)}>
        <Field label="Titre" required maxLength={160} placeholder="Ex. point d’équipe" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <div className="kind-pick" role="radiogroup" aria-label="Type">
          {(Object.keys(KINDS) as EventKind[]).map((k) => <label key={k} className={`kind-chip kind-${k.toLowerCase()}`}><input type="radio" name="kind" checked={form.kind === k} onChange={() => setForm({ ...form, kind: k })} />{KINDS[k]}</label>)}
        </div>
        <div className="form-row-3">
          <Field label="Jour" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <TimeField label="Début" required value={form.start} onChange={(v) => setForm({ ...form, start: v })} />
          <TimeField label="Fin" required value={form.end} onChange={(v) => setForm({ ...form, end: v })} />
        </div>
        <Field label="Lieu" hint="Facultatif" maxLength={160} placeholder="Ex. salle 2, terrain Kinindo" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
        {error && <Notice tone="danger">{error}</Notice>}
      </form>}
    </Modal>
    <Modal open={!!task} title={task?.title ?? ''} meta={task ? `Tâche · ${TASK_STATUS[task.status]} · ${task.progress} %` : undefined} onClose={() => setTask(null)}
      footer={task && !person ? <Button icon="tasks" onClick={() => { setTask(null); location.hash = 'tasks'; }}>Ouvrir dans Mes tâches</Button> : undefined}>
      {task && <div className="task-sheet">
        <div className="task-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={task.progress}><span style={{ width: `${task.progress}%` }} /></div>
        <dl>
          <div><dt>Début</dt><dd>{frDay(task.workDate)}</dd></div>
          <div><dt>Échéance</dt><dd>{task.dueDate ? frDay(task.dueDate) : 'Aucune : jusqu’à ce qu’elle soit terminée'}</dd></div>
          <div><dt>Créneau</dt><dd>{task.startTime ? `${task.startTime} – ${task.endTime}` : 'Sans horaire précis'}</dd></div>
          <div><dt>État</dt><dd><Tag tone={task.status === 'DONE' ? 'ok' : task.late ? 'danger' : task.status === 'DOING' ? 'accent' : task.status === 'BLOCKED' ? 'warn' : 'neutral'}>{task.late ? 'En retard' : TASK_STATUS[task.status]}</Tag></dd></div>
        </dl>
        <small className="muted">{person ? 'Tâche de la personne, telle qu’elle la suit dans « Mes tâches ».' : 'La progression se met à jour dans « Mes tâches ».'}</small>
      </div>}
    </Modal>
    {dialog}
  </Page>;
}
const feature: Feature = { path: 'agenda', label: 'Agenda', order: 30, roles: ['ADMIN', 'HR', 'COORDINATOR', 'MEMBER'], Component: AgendaPage };
export default feature;
