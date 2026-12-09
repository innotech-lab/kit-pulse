// Départs non pointés (RH et admin) : liste des 30 derniers jours et ajout de l'heure de départ réelle.
import { useCallback, useEffect, useState } from 'react';
import { addSiteDays, siteDay, siteInstant, siteTime, type AttendanceDay, type DirectoryEntry } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import { Avatar, Button, Card, Empty, Field, Loading, Modal, Notice, Tag, TimeField, useAutoRefresh } from '../../ui/components.tsx';

const longDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

export function MissingOutCard() {
  const [days, setDays] = useState<AttendanceDay[] | null>(null), [names, setNames] = useState<Map<number, string>>(new Map());
  const [error, setError] = useState(''), [done, setDone] = useState(''), [fixing, setFixing] = useState<AttendanceDay | null>(null);
  const load = useCallback(async () => {
    const to = siteDay(), from = addSiteDays(to, -30);
    try { setDays((await api<AttendanceDay[]>('GET', `/attendance?from=${from}&to=${to}`)).filter((d) => d.missingOut).sort((a, b) => b.workDate.localeCompare(a.workDate))); }
    catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
  }, []);
  useEffect(() => { void load(); api<DirectoryEntry[]>('GET', '/users/directory').then((d) => setNames(new Map(d.map((x) => [x.id, x.fullName])))).catch(() => {}); }, [load]);
  useAutoRefresh(load);
  const who = (id: number) => names.get(id) ?? `Compte ${id}`;
  return <Card title="Départs non pointés" meta={days ? `${days.length} sur 30 jours` : undefined}>
    {error && <Notice tone="danger">{error}</Notice>}
    {done && <Notice tone="ok">{done}</Notice>}
    {!days ? <Loading /> : days.length === 0 ? <Empty title="Aucun départ manquant">Toutes les journées des 30 derniers jours ont un départ.</Empty> :
      <ul className="feature-list">{days.map((d) => <li key={`${d.userId}-${d.workDate}`}><div className="feature-actions">
        <Avatar name={who(d.userId)} /><strong>{who(d.userId)}</strong><span>{longDay(d.workDate)}</span>
        {d.firstIn && <span className="mono">arrivée {siteTime(d.firstIn)}</span>}<Tag tone="warn">Départ manquant</Tag>
        <Button size="sm" icon="clock" onClick={() => { setDone(''); setFixing(d); }}>Ajouter le départ</Button>
      </div></li>)}</ul>}
    <AddDeparture day={fixing} name={fixing ? who(fixing.userId) : ''} onClose={() => setFixing(null)} onDone={(msg) => { setFixing(null); setDone(msg); void load(); }} />
  </Card>;
}

function AddDeparture({ day, name, onClose, onDone }: { day: AttendanceDay | null; name: string; onClose: () => void; onDone: (msg: string) => void }) {
  const [at, setAt] = useState('17:00'), [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setAt('17:00'); setReason(''); setError(''); }, [day]);
  async function save() {
    if (!day) return;
    setBusy(true); setError('');
    try { await api('POST', '/presence/manual', { body: { userId: day.userId, type: 'OUT', at: siteInstant(day.workDate, at).toISOString(), reason: reason.trim() } }); onDone(`Départ de ${name} enregistré à ${at}`); }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); }
    finally { setBusy(false); }
  }
  return <Modal open={!!day} size="sm" title="Ajouter le départ" meta={day ? `${name} · ${longDay(day.workDate)}${day.firstIn ? ` · arrivée à ${siteTime(day.firstIn)}` : ''}` : undefined} onClose={onClose}
    footer={<><Button variant="secondary" onClick={onClose}>Annuler</Button><Button icon="check" disabled={busy || !at || reason.trim().length < 3} onClick={() => void save()}>{busy ? 'Enregistrement…' : 'Enregistrer le départ'}</Button></>}>
    <TimeField label="Heure de départ" value={at} onChange={setAt} required step={5} />
    <Field label="Motif" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. : oubli, confirmé par la personne" maxLength={300} hint="La correction est tracée dans le journal et la personne est prévenue." />
    {error && <Notice tone="danger">{error}</Notice>}
  </Modal>;
}
