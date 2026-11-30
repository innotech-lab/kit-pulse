// Conges : chacun ecrit sa lettre de demande ; les RH et l'administration accordent (dates ajustables) ou refusent.
// Un conge accorde est connu du systeme : ses jours sont « En conge », ni absence ni retard.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Leave, LeaveKind } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import type { Feature } from '../../core/feature.ts';
import { useSession } from '../../core/session.tsx';
import { Avatar, Button, Card, Empty, Field, Icon, Loading, Modal, Notice, Page, SelectField, Tag, useAutoRefresh, useConfirm, type Tone } from '../../ui/components.tsx';
import { hasPlaceholder, letterTemplate } from './letters.ts';
import { exportLeavePdf } from './pdf.ts';

export const KIND_LABEL: Record<LeaveKind, string> = {
  ANNUAL: 'Congé annuel', SICK: 'Congé maladie', MATERNITY: 'Congé de maternité', PATERNITY: 'Congé de paternité',
  FAMILY: 'Congé de circonstance', UNPAID: 'Congé sans solde', OTHER: 'Autre congé',
};
const SUBJECT: Record<LeaveKind, string> = {
  ANNUAL: 'Demande de congé annuel', SICK: 'Demande de congé maladie', MATERNITY: 'Demande de congé de maternité', PATERNITY: 'Demande de congé de paternité',
  FAMILY: 'Demande de congé de circonstance', UNPAID: 'Demande de congé sans solde', OTHER: 'Demande de congé',
};
const localToday = () => new Date().toLocaleDateString('en-CA');
const fr = (d: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', opts);
const period = (a: string, b: string) => (a === b ? `le ${fr(a)}` : `du ${fr(a, { day: 'numeric', month: 'long' })} au ${fr(b)}`);
const calendarDays = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86_400_000) + 1;
const granted = (l: Leave) => ({ from: l.grantedStart ?? l.startDate, to: l.grantedEnd ?? l.endDate });

/** Etat lisible d'une demande (avec le moment, pour un conge accorde). */
function stateOf(l: Leave, today = localToday()): { tone: Tone; label: string } {
  if (l.status === 'PENDING') return { tone: 'warn', label: 'En attente' };
  if (l.status === 'REJECTED') return { tone: 'danger', label: 'Refusé' };
  if (l.status === 'CANCELLED') return { tone: 'neutral', label: l.reviewedBy ? 'Annulé' : 'Retiré' };
  const g = granted(l);
  return g.to < today ? { tone: 'neutral', label: 'Terminé' } : g.from <= today ? { tone: 'accent', label: 'En congé' } : { tone: 'ok', label: 'Accordé' };
}

/** La lettre, presentee comme un courrier. */
function Letter({ leave }: { leave: Leave }) {
  return <article className="letter">
    <header><span>{leave.fullName}<small className="mono">{leave.badgeId}</small></span><time>Le {fr(leave.createdAt.slice(0, 10))}</time></header>
    <p className="letter-to">À l’attention des Ressources humaines, KiT Hub</p>
    <p className="letter-subject"><strong>Objet :</strong> {leave.subject}</p>
    <div className="letter-body">{leave.letter}</div>
    <p className="letter-sign">{leave.fullName}</p>
  </article>;
}

function LeaveRow({ leave, mine, onOpen }: { leave: Leave; mine: boolean; onOpen: () => void }) {
  const st = stateOf(leave), g = granted(leave);
  const changed = leave.status === 'APPROVED' && (g.from !== leave.startDate || g.to !== leave.endDate);
  return <li>
    <button type="button" className="leave-row" onClick={onOpen}>
      {!mine && <Avatar name={leave.fullName} />}
      <span className="leave-main">
        <strong>{mine ? leave.subject : leave.fullName}</strong>
        <small>{KIND_LABEL[leave.kind]} · {period(g.from, g.to)} · {leave.workDays} jour{leave.workDays > 1 ? 's' : ''} de travail{changed ? ' · dates ajustées' : ''}</small>
      </span>
      <Tag tone={st.tone}>{st.label}</Tag>
      <Icon name="chevronRight" size={16} />
    </button>
  </li>;
}

function LeavesPage() {
  const { user } = useSession();
  const manager = user?.role === 'ADMIN' || user?.role === 'HR';
  const [tab, setTab] = useState<'todo' | 'current' | 'mine' | 'history'>(manager ? 'todo' : 'mine');
  const [mine, setMine] = useState<Leave[] | null>(null);
  const [all, setAll] = useState<Leave[] | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState<Leave | null>(null);
  const { confirm, dialog } = useConfirm();

  const load = useCallback(() => {
    api<Leave[]>('GET', '/leaves/me').then(setMine).catch((e: Error) => setError(e.message));
    if (manager) api<Leave[]>('GET', '/leaves').then(setAll).catch((e: Error) => setError(e.message));
  }, [manager]);
  useEffect(load, [load]);
  useAutoRefresh(load);

  const today = localToday();
  const others = (all ?? []).filter((l) => l.userId !== user?.id);
  const pending = others.filter((l) => l.status === 'PENDING');
  const current = others.filter((l) => l.status === 'APPROVED' && granted(l).to >= today).sort((a, b) => granted(a).from.localeCompare(granted(b).from));
  const history = others.filter((l) => l.status !== 'PENDING' && !current.includes(l));
  const onLeaveNow = current.filter((l) => granted(l).from <= today).length;
  const list = tab === 'todo' ? pending : tab === 'current' ? current : tab === 'history' ? history : mine ?? [];
  const loading = tab === 'mine' ? mine === null : all === null;
  const done = (message: string) => { setNotice(message); setOpen(null); load(); };

  async function withdraw(l: Leave) {
    if (!(await confirm({ title: 'Retirer cette demande ?', message: 'Les RH ne la traiteront pas. Vous pourrez en écrire une nouvelle.', confirmLabel: 'Retirer', danger: true }))) return;
    try { await api('POST', `/leaves/${l.id}/withdraw`); done('Demande retirée'); } catch (e) { setError((e as Error).message); }
  }

  const empty = { todo: ['Aucune demande à traiter', 'Les nouvelles demandes de congé arriveront ici, avec une notification.'],
    current: ['Personne en congé', 'Les congés accordés, en cours et à venir, apparaîtront ici.'],
    history: ['Aucun historique', 'Les demandes traitées apparaîtront ici.'],
    mine: ['Aucune demande de congé', 'Écrivez votre lettre avec « Demander un congé ». Vous serez notifié de la décision.'] }[tab];

  return <Page title="Congés" meta={manager ? `${pending.length} à traiter · ${onLeaveNow} en congé aujourd’hui` : 'Vos demandes et leurs décisions'}
    actions={<Button icon="plus" onClick={() => { setError(''); setAsking(true); }}>Demander un congé</Button>}>
    {notice && <Notice tone="ok">{notice}</Notice>}
    {error && <Notice tone="danger">{error}</Notice>}
    {manager && <div className="segmented" role="tablist" aria-label="Congés" style={{ justifySelf: 'start' }}>
      {([['todo', `À traiter${pending.length ? ` · ${pending.length}` : ''}`], ['current', 'En cours et à venir'], ['history', 'Historique'], ['mine', 'Mes demandes']] as const)
        .map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} aria-pressed={tab === id} onClick={() => { setTab(id); setNotice(''); }}>{label}</button>)}
    </div>}
    <Card>
      {loading ? <Loading /> : list.length === 0 ? <Empty title={empty[0]!}>{empty[1]}</Empty>
        : <ul className="leave-list">{list.map((l) => <LeaveRow key={l.id} leave={l} mine={tab === 'mine'} onOpen={() => { setError(''); setOpen(l); }} />)}</ul>}
    </Card>
    {asking && <RequestModal onClose={() => setAsking(false)} onDone={() => { setAsking(false); setTab('mine'); done('Demande envoyée aux RH. Vous serez notifié de leur décision.'); }} />}
    {open && (manager && open.userId !== user?.id
      ? <DecisionModal leave={open} onClose={() => setOpen(null)} onDone={done} />
      : <Modal open title={open.subject} meta={`${KIND_LABEL[open.kind]} · ${period(open.startDate, open.endDate)}`} onClose={() => setOpen(null)}
        footer={<>{manager && <Button variant="secondary" icon="download" className="push-left" onClick={() => exportLeavePdf(open, user?.fullName ?? 'KIT-Pulse')}>Exporter en PDF</Button>}{open.status === 'PENDING' && <Button variant="danger" icon="x" onClick={() => void withdraw(open)}>Retirer la demande</Button>}</>}>
        <Decision leave={open} />
        <Letter leave={open} />
      </Modal>)}
    {dialog}
  </Page>;
}

/** Bandeau de la decision des RH (vu par la personne et dans l'historique). */
function Decision({ leave }: { leave: Leave }) {
  const st = stateOf(leave), g = granted(leave);
  if (leave.status === 'PENDING') return <div className="arrive-result is-warn"><Icon name="clock" size={20} /><div><strong>En attente de décision</strong><span>Les RH et l’administration ont été notifiées. Vous recevrez une notification.</span></div></div>;
  const tone = leave.status === 'APPROVED' ? 'ok' : leave.status === 'REJECTED' ? 'danger' : 'warn';
  const title = leave.status === 'APPROVED' ? `${st.label} ${period(g.from, g.to)}` : st.label;
  return <div className={`arrive-result is-${tone}`}><Icon name={leave.status === 'APPROVED' ? 'check' : leave.status === 'REJECTED' ? 'x' : 'info'} size={20} />
    <div><strong>{title}{leave.status === 'APPROVED' ? ` · ${leave.workDays} jour${leave.workDays > 1 ? 's' : ''} de travail` : ''}</strong>
      <span>{[leave.reviewedBy && `Par ${leave.reviewedBy}`, leave.reviewNote].filter(Boolean).join(' · ') || ' '}</span></div></div>;
}

function RequestModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { user } = useSession();
  const [kind, setKind] = useState<LeaveKind>('ANNUAL');
  const [startDate, setStart] = useState(''), [endDate, setEnd] = useState('');
  const [subject, setSubject] = useState(SUBJECT.ANNUAL), [subjectEdited, setSubjectEdited] = useState(false);
  const [letter, setLetter] = useState(() => letterTemplate('ANNUAL', '', ''));
  const [letterEdited, setLetterEdited] = useState(false);
  useEffect(() => { if (!letterEdited) setLetter(letterTemplate(kind, startDate, endDate)); }, [kind, startDate, endDate, letterEdited]);
  const toFill = hasPlaceholder(letter);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const days = startDate && endDate && startDate <= endDate ? calendarDays(startDate, endDate) : null;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (toFill) { setError('Complétez le passage entre crochets [ … ] dans la lettre avant d’envoyer.'); return; }
    setBusy(true); setError('');
    try { await api('POST', '/leaves', { body: { kind, startDate, endDate, subject, letter } }); onDone(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return <Modal open size="lg" dismissible={false} title="Demander un congé" meta="Votre lettre est envoyée aux RH et à l’administration" onClose={() => { if (!busy) onClose(); }}
    footer={<><Button variant="secondary" disabled={busy} onClick={onClose}>Annuler</Button><Button type="submit" form="leave-form" icon="check" disabled={busy || toFill}>{busy ? 'Envoi…' : 'Envoyer la demande'}</Button></>}>
    {error && <Notice tone="danger">{error}</Notice>}
    <form id="leave-form" className="leave-form" onSubmit={(e) => void submit(e)}>
      <div className="leave-fields">
        <SelectField label="Type de congé" value={kind} onChange={(e) => { const k = e.target.value as LeaveKind; setKind(k); if (!subjectEdited) setSubject(SUBJECT[k]); }}>
          {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </SelectField>
        <Field label="Du" type="date" required value={startDate} onChange={(e) => { setStart(e.target.value); if (!endDate || endDate < e.target.value) setEnd(e.target.value); }} />
        <Field label="Au (inclus)" type="date" required min={startDate || undefined} value={endDate} onChange={(e) => setEnd(e.target.value)} />
        <p className="muted leave-count">{days ? `${days} jour${days > 1 ? 's' : ''} calendaire${days > 1 ? 's' : ''} · les week-ends et jours fériés ne comptent pas` : 'Choisissez les dates'}</p>
      </div>
      <div className="letter is-editing">
        <header><span>{user?.fullName}<small className="mono">{user?.badgeId}</small></span><time>Le {fr(localToday())}</time></header>
        <p className="letter-to">À l’attention des Ressources humaines, KiT Hub</p>
        <label className="letter-subject"><strong>Objet :</strong><input required minLength={3} maxLength={150} value={subject} onChange={(e) => { setSubject(e.target.value); setSubjectEdited(true); }} aria-label="Objet de la lettre" /></label>
        <textarea className="letter-body" required minLength={30} maxLength={5000} value={letter} onChange={(e) => { setLetter(e.target.value); setLetterEdited(true); }} aria-label="Votre lettre"
          placeholder={'Madame, Monsieur,\n\nJe sollicite un congé… (motif, organisation de votre travail pendant l’absence, joignabilité)\n\nVeuillez agréer, Madame, Monsieur, mes salutations distinguées.'} />
        <p className="letter-sign">{user?.fullName}<small>{letter.trim().length < 30 ? ` · encore ${30 - letter.trim().length} caractères au moins` : ''}</small></p>
      </div>
      <p className="leave-hint">
        {kind === 'OTHER' ? <><Icon name="edit" size={14} /> Écrivez votre lettre : précisez le motif et les dates.</>
          : toFill ? <><Icon name="alert" size={14} /> Complétez le passage entre crochets, puis envoyez.</>
          : letterEdited ? <><Icon name="edit" size={14} /> Lettre modifiée. <button type="button" className="link-btn" onClick={() => setLetterEdited(false)}>Revenir au modèle</button></>
          : <><Icon name="check" size={14} /> Lettre prête : relisez, modifiez si besoin, puis envoyez.</>}
      </p>
    </form>
  </Modal>;
}

function DecisionModal({ leave, onClose, onDone }: { leave: Leave; onClose: () => void; onDone: (message: string) => void }) {
  const { confirm, dialog } = useConfirm();
  const { user } = useSession();
  const pdf = <Button variant="secondary" icon="download" className="push-left" onClick={() => exportLeavePdf(leave, user?.fullName ?? 'KIT-Pulse')}>Exporter en PDF</Button>;
  const g = granted(leave);
  const [from, setFrom] = useState(g.from), [to, setTo] = useState(g.to);
  const [note, setNote] = useState(''), [refusing, setRefusing] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const pending = leave.status === 'PENDING';
  const running = leave.status === 'APPROVED' && g.to >= localToday();
  async function act(body: unknown, path: string, message: string) {
    setBusy(true); setError('');
    try { await api('POST', `/leaves/${leave.id}/${path}`, { body }); onDone(message); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function reject() {
    if (note.trim().length < 3) { setError('Indiquez le motif du refus : la personne le verra.'); return; }
    if (await confirm({ title: 'Refuser ce congé ?', message: `${leave.fullName} sera notifié du refus et du motif.`, confirmLabel: 'Refuser', danger: true })) void act({ status: 'REJECTED', note }, 'decision', 'Congé refusé, la personne est notifiée');
  }
  async function cancel() {
    const started = g.from <= localToday();
    if (await confirm({ title: started ? 'Arrêter ce congé aujourd’hui ?' : 'Annuler ce congé ?', message: started ? 'Le congé s’arrêtera hier ; les jours passés restent en congé. La personne est notifiée.' : 'Le congé ne comptera plus. La personne est notifiée.', confirmLabel: started ? 'Arrêter le congé' : 'Annuler le congé', danger: true }))
      void act({ note: note.trim() || null }, 'cancel', started ? 'Congé arrêté, la personne est notifiée' : 'Congé annulé, la personne est notifiée');
  }
  return <Modal open size="lg" dismissible={false} title={`${KIND_LABEL[leave.kind]} · ${leave.fullName}`}
    meta={`Demandé ${period(leave.startDate, leave.endDate)} · reçu le ${fr(leave.createdAt.slice(0, 10))}`} onClose={() => { if (!busy) onClose(); }}
    footer={pending && refusing ? <>
      <Button variant="secondary" disabled={busy} onClick={() => { setRefusing(false); setError(''); }}>Annuler le refus</Button>
      <Button variant="danger" icon="x" disabled={busy || note.trim().length < 3} onClick={() => void reject()}>{busy ? 'Enregistrement…' : 'Refuser le congé'}</Button>
    </> : pending ? <>
      {pdf}
      <Button variant="danger" icon="x" disabled={busy} onClick={() => { setRefusing(true); setError(''); }}>Refuser</Button>
      <Button icon="check" disabled={busy || !from || !to || from > to} onClick={() => void act({ status: 'APPROVED', grantedStart: from, grantedEnd: to, note: note.trim() || null }, 'decision', 'Congé accordé, la personne est notifiée')}>{busy ? 'Enregistrement…' : 'Accorder le congé'}</Button>
    </> : <>{pdf}{running && <Button variant="danger" disabled={busy} onClick={() => void cancel()}>{g.from <= localToday() ? 'Arrêter le congé (retour anticipé)' : 'Annuler le congé'}</Button>}</>}>
    {error && <Notice tone="danger">{error}</Notice>}
    <div className="leave-decide">
      <Letter leave={leave} />
      <aside className="leave-side">
        {pending && refusing ? <>
          <h3>Refuser la demande</h3>
          <label className="field">Motif du refus<textarea autoFocus required maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="La personne verra ce motif" /></label>
          <small className="muted">La personne est notifiée du refus et du motif.</small>
        </> : pending ? <>
          <h3>Décision</h3>
          <Field label="Accordé du" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} />
          <Field label="Au (inclus)" type="date" required min={from} value={to} onChange={(e) => setTo(e.target.value)} />
          {(from !== leave.startDate || to !== leave.endDate) && <Notice tone="warn">Dates différentes de la demande : la personne verra « dates ajustées ».</Notice>}
          <label className="field">Message à la personne<textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Facultatif" /></label>
          <small className="muted">Accordé, le congé est pris en compte automatiquement : ses jours ne seront ni des absences ni des retards.</small>
        </> : <>
          <Decision leave={leave} />
          {running && <label className="field">Motif (facultatif)<textarea maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. retour anticipé" /></label>}
        </>}
      </aside>
    </div>
    {dialog}
  </Modal>;
}

const feature: Feature = { path: 'conges', label: 'Congés', order: 45, Component: LeavesPage };
export default feature;
