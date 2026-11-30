// Recap d'activite : ce que la personne a fait sur la semaine ou le mois (taches, notes, agenda, presence).
// Chacun voit le sien ; les RH et l'administration choisissent la personne. Export PDF pour les rapports.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActivityReport, DirectoryEntry, EventKind, TaskStatus } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import type { Feature } from '../../core/feature.ts';
import { useSession } from '../../core/session.tsx';
import { Button, Card, Empty, IconButton, Loading, Notice, Page, Stat, Tag, useAutoRefresh } from '../../ui/components.tsx';
import { hours, printDocument, recapDocument } from './pdf.ts';

type Period = 'week' | 'month';
const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function bounds(period: Period, anchor: Date) {
  if (period === 'month') {
    const a = new Date(anchor.getFullYear(), anchor.getMonth(), 1), b = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    return { from: key(a), to: key(b), label: a.toLocaleDateString('fr', { month: 'long', year: 'numeric' }) };
  }
  const mon = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - ((anchor.getDay() + 6) % 7));
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  return { from: key(mon), to: key(sun), label: `semaine du ${mon.toLocaleDateString('fr', { day: 'numeric', month: 'long' })} au ${sun.toLocaleDateString('fr', { day: 'numeric', month: 'long', year: 'numeric' })}` };
}
const move = (period: Period, d: Date, n: number) => period === 'month' ? new Date(d.getFullYear(), d.getMonth() + n, 1) : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n);
const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00`).toLocaleDateString('fr', { weekday: 'short', day: 'numeric', month: 'short' });
const hm = (iso: string) => new Date(iso).toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' });
const STATUS: Record<TaskStatus, string> = { TODO: 'À faire', DOING: 'En cours', BLOCKED: 'Bloquée', DONE: 'Terminée', CANCELLED: 'Annulée' };
const KIND: Record<EventKind, string> = { MEETING: 'Réunion', FIELD: 'Terrain', FOCUS: 'Travail concentré', OTHER: 'Autre' };

function RecapPage() {
  const { user } = useSession();
  const manager = user?.role === 'ADMIN' || user?.role === 'HR';
  const [period, setPeriod] = useState<Period>('week');
  const [anchor, setAnchor] = useState(() => new Date());
  const [person, setPerson] = useState('');
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [report, setReport] = useState<ActivityReport | null>(null);
  const [error, setError] = useState('');
  const b = useMemo(() => bounds(period, anchor), [period, anchor]);
  const current = useMemo(() => bounds(period, new Date()).from === b.from, [period, b.from]);

  useEffect(() => {
    if (!manager) return;
    api<DirectoryEntry[]>('GET', '/users/directory').then((d) => {
      setDirectory(d);
      // L'administration n'a pas d'activite propre : on ouvre directement sur une personne.
      if (user?.role === 'ADMIN') setPerson((p) => p || String(d.find((x) => x.id !== user.id)?.id ?? ''));
    }).catch(() => {});
  }, [manager, user?.role, user?.id]);
  const load = useCallback(() => {
    if (user?.role === 'ADMIN' && !person) return;
    return api<ActivityReport>('GET', `/reports/activity?from=${b.from}&to=${b.to}${person ? `&userId=${person}` : ''}`)
      .then((r) => { setReport(r); setError(''); }).catch((e: Error) => setError(e.message));
  }, [b.from, b.to, person, user?.role]);
  useEffect(() => { setReport(null); void load(); }, [load]);
  useAutoRefresh(load);

  const r = report;
  const notesByDay = useMemo(() => {
    const m = new Map<string, ActivityReport['notes']>();
    for (const n of r?.notes ?? []) { const k = new Date(n.at).toLocaleDateString('en-CA'); m.set(k, [...(m.get(k) ?? []), n]); }
    return [...m.entries()];
  }, [r]);
  const label = `${period === 'week' ? 'de la ' : 'de '}${b.label}`;

  return <Page title="Récap d’activité" meta={`${r ? r.person.fullName : user?.fullName ?? ''} · ${b.label}`}
    actions={<>
      <div className="segmented" role="group" aria-label="Période">{(['week', 'month'] as const).map((p) => <button key={p} type="button" aria-pressed={period === p} onClick={() => { setPeriod(p); setAnchor(new Date()); }}>{p === 'week' ? 'Semaine' : 'Mois'}</button>)}</div>
      <div className="week-nav">
        <IconButton icon="chevronLeft" label={period === 'week' ? 'Semaine précédente' : 'Mois précédent'} onClick={() => setAnchor(move(period, anchor, -1))} />
        <Button variant="secondary" size="sm" disabled={current} onClick={() => setAnchor(new Date())}>{period === 'week' ? 'Cette semaine' : 'Ce mois'}</Button>
        <IconButton icon="chevronRight" label={period === 'week' ? 'Semaine suivante' : 'Mois suivant'} disabled={current} onClick={() => setAnchor(move(period, anchor, 1))} />
      </div>
      {manager && <select className="compact-select" aria-label="Récap de" value={person} onChange={(e) => setPerson(e.target.value)}>
        {user?.role !== 'ADMIN' && <option value="">Mon récap</option>}
        {directory.filter((d) => d.id !== user?.id).map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
      </select>}
      <Button icon="download" disabled={!r} onClick={() => r && printDocument(recapDocument(r, label, `${location.origin}/kithub.png`, user?.fullName ?? 'KIT-Pulse'))}>Exporter en PDF</Button>
    </>}>
    {error && <Notice tone="danger">{error}</Notice>}
    {!r ? <Card><Loading /></Card> : <>
      <section className="stats">
        <Stat label="Tâches terminées" value={r.done.length} note={r.done.filter((t) => t.late).length ? `${r.done.filter((t) => t.late).length} après l’échéance` : 'sur la période'} accent />
        <Stat label="En cours" value={r.open.length} note={r.open.filter((t) => t.late).length ? `${r.open.filter((t) => t.late).length} en retard` : 'à la fin de la période'} />
        <Stat label="Présence" value={<>{r.attendance.presentDays}<span className="muted" style={{ fontSize: 18 }}> / {r.attendance.expectedDays} j</span></>} note={`${r.attendance.lateDays} retard${r.attendance.lateDays > 1 ? 's' : ''}${r.attendance.leaveDays ? ` · ${r.attendance.leaveDays} j de congé` : ''}`} />
        <Stat label="Heures au bureau" value={hours(r.attendance.workedMinutes)} note={r.attendance.overtimeMinutes ? `dont ${hours(r.attendance.overtimeMinutes)} sup.` : 'arrivée → départ'} />
      </section>
      <div className="split recap-split">
        <div className="grid">
          <Card title="Ce qui a été fait" meta={`${r.done.length}`}>
            {r.done.length === 0 ? <Empty title="Aucune tâche terminée sur la période" /> : <ul className="recap-list">{r.done.map((t) => <li key={t.id}>
              <div><strong>{t.title}</strong>{t.description && <p>{t.description}</p>}</div>
              <span className="recap-when">{t.completedOn ? day(t.completedOn) : ''}{t.late && <Tag tone="warn">après l’échéance</Tag>}</span>
            </li>)}</ul>}
          </Card>
          <Card title="Journal de progression" meta={`${r.notes.length} note${r.notes.length > 1 ? 's' : ''}`}>
            {notesByDay.length === 0 ? <Empty title="Aucune note de progression">Les notes laissées en mettant à jour une tâche apparaîtront ici</Empty> :
              <ol className="recap-journal">{notesByDay.map(([d, list]) => <li key={d}><span className="recap-day">{day(d)}</span><ul>{list.map((n, i) => <li key={i}><strong>{n.taskTitle}</strong> <span className="mono muted">{n.progress} %</span><p>{n.note}</p></li>)}</ul></li>)}</ol>}
          </Card>
        </div>
        <div className="grid">
          <Card title="En cours" meta={`${r.open.length}`}>
            {r.open.length === 0 ? <Empty title="Rien en cours" /> : <ul className="recap-list">{r.open.map((t) => <li key={t.id} className="is-open">
              <div><strong>{t.title}</strong><span className="muted">{STATUS[t.status]}{t.dueDate ? ` · échéance ${day(t.dueDate)}` : ' · sans échéance'}</span>
                <div className="task-progress-bar"><span style={{ width: `${t.progress}%` }} /></div></div>
              <span className="recap-when mono">{t.progress} %{t.late && <Tag tone="danger">en retard</Tag>}</span>
            </li>)}</ul>}
          </Card>
          <Card title="Agenda" meta={`${r.events.length}`}>
            {r.events.length === 0 ? <Empty title="Aucun événement" /> : <ul className="recap-list">{r.events.map((e) => <li key={e.id}>
              <div><strong>{e.title}</strong><span className="muted">{KIND[e.kind]}{e.location ? ` · ${e.location}` : ''}</span></div>
              <span className="recap-when mono">{day(e.startsAt)} · {hm(e.startsAt)}</span>
            </li>)}</ul>}
          </Card>
        </div>
      </div>
    </>}
  </Page>;
}

const feature: Feature = { path: 'recap', label: 'Récap d’activité', order: 55, Component: RecapPage };
export default feature;
