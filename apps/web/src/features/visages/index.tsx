// Visages à valider : enregistrements faits par les personnes elles-mêmes, à vérifier par les RH ou l'administration.
// Les photos sont montrées une seule fois et supprimées après la décision. Invitation des personnes sans visage.
import { useCallback, useEffect, useState } from 'react';
import type { FaceRequest } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import type { Feature } from '../../core/feature.ts';
import { useSession } from '../../core/session.tsx';
import { Avatar, Button, Card, Empty, Loading, Modal, Notice, Page, Tag, TextArea, useAutoRefresh, useConfirm } from '../../ui/components.tsx';

const fr = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

function FaceReviewsPage() {
  const { user } = useSession();
  const { confirm, dialog } = useConfirm();
  const [items, setItems] = useState<FaceRequest[] | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [open, setOpen] = useState<FaceRequest | null>(null), [refusing, setRefusing] = useState(false), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(() => api<FaceRequest[]>('GET', '/users/face/requests').then((v) => { setItems(v); setError(''); }).catch((e: Error) => setError(e.message)), []);
  useEffect(() => { void load(); }, [load]);
  useAutoRefresh(load);
  async function decide(r: FaceRequest, approved: boolean) {
    if (approved && !(await confirm({ title: 'Valider ce visage ?', message: `Il servira à reconnaître ${r.fullName} au pointage.`, confirmLabel: 'Valider' }))) return;
    setBusy(true); setError('');
    try { await api('POST', `/users/face/requests/${r.id}`, { body: approved ? { status: 'APPROVED', note: null } : { status: 'REJECTED', note: note.trim() } }); setOpen(null); setNotice(approved ? `Visage de ${r.fullName} validé` : `Visage de ${r.fullName} refusé, la personne est notifiée`); void load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function invite() {
    setBusy(true); setError('');
    try { const { invited } = await api<{ invited: number }>('POST', '/users/face/invite'); setNotice(invited ? `${invited} personne${invited > 1 ? 's' : ''} invitée${invited > 1 ? 's' : ''} à enregistrer son visage` : 'Tout le monde a déjà un visage enregistré ou en attente'); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <Page title="Visages à valider" meta={items ? `${items.length} en attente` : 'Lecture…'} actions={<Button icon="camera" variant="secondary" disabled={busy} onClick={() => void invite()}>Inviter les personnes sans visage</Button>}>
    {error && <Notice tone="danger">{error}</Notice>}{notice && <Notice tone="ok">{notice}</Notice>}
    <Card>
      {!items ? <Loading /> : !items.length ? <Empty title="Aucun visage à valider">Les enregistrements envoyés par l’équipe apparaîtront ici</Empty> :
        <ul className="review-list">{items.map((r) => <li key={r.id} className="card review">
          <div className="review-who"><Avatar name={r.fullName} /><div><strong>{r.fullName}</strong><small>{r.badgeId} · envoyé le {fr(r.createdAt)} · {r.photos} photos</small></div>{r.alreadyEnrolled ? <Tag tone="warn">Remplace l’actuel</Tag> : <Tag>Nouveau</Tag>}</div>
          <div className="feature-actions"><Button onClick={() => { setError(''); setNote(''); setRefusing(false); setOpen(r); }}>Voir et décider</Button></div>
        </li>)}</ul>}
    </Card>
    <Modal open={!!open} size="lg" dismissible={!busy} onClose={() => setOpen(null)} title={open ? `${refusing ? 'Refuser le visage de' : 'Visage de'} ${open.fullName}` : ''}
      meta={open ? `${open.badgeId} · consentement accepté le ${fr(open.createdAt)}` : undefined}
      footer={open && open.userId !== user?.id ? refusing
        ? <><Button variant="secondary" disabled={busy} onClick={() => setRefusing(false)}>Annuler le refus</Button><Button variant="danger" icon="x" disabled={busy || note.trim().length < 3} onClick={() => void decide(open, false)}>Refuser le visage</Button></>
        : <><Button variant="danger" icon="x" disabled={busy} onClick={() => setRefusing(true)}>Refuser</Button><Button icon="check" disabled={busy} onClick={() => void decide(open, true)}>Valider</Button></> : undefined}>
      {open && <div className="grid">
        <p className="muted" style={{ margin: 0 }}>Vérifiez que c’est bien {open.fullName}, net et bien visible. Les photos seront supprimées après votre décision.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>{Array.from({ length: open.photos }, (_, n) => <img key={n} src={`/api/users/face/requests/${open.id}/photos/${n}`} alt={`Photo ${n + 1} de ${open.fullName}`} style={{ width: '100%', aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: 12, transform: 'scaleX(-1)' }} />)}</div>
        {open.userId === user?.id && <Notice>Une autre personne doit valider votre propre visage.</Notice>}
        {refusing && <TextArea label="Motif du refus" required autoFocus maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. photos floues, ce n’est pas la bonne personne" />}
      </div>}
    </Modal>
    {dialog}
  </Page>;
}

const feature: Feature = { path: 'visages', label: 'Visages à valider', order: 67, roles: ['ADMIN', 'HR'], Component: FaceReviewsPage };
export default feature;
