// Mon visage : état de mon enregistrement, lettre de consentement, enregistrement autonome (validé ensuite par
// les RH ou l'administration) et retrait du consentement.
import { useCallback, useEffect, useState } from 'react';
import type { MyFaceStatus } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import type { Feature } from '../../core/feature.ts';
import { useSession } from '../../core/session.tsx';
import { Button, Card, Loading, Modal, Notice, Page, Tag, useConfirm } from '../../ui/components.tsx';
import { ConsentLetter, FaceEnrollment } from '../admin/FaceEnrollment.tsx';

const fr = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

function MyFacePage() {
  const { user } = useSession();
  const { confirm, dialog } = useConfirm();
  const [s, setS] = useState<MyFaceStatus | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [enrolling, setEnrolling] = useState(false), [letter, setLetter] = useState(false);
  const load = useCallback(() => api<MyFaceStatus>('GET', '/users/me/face').then((v) => { setS(v); setError(''); }).catch((e: Error) => setError(e.message)), []);
  useEffect(() => { void load(); }, [load]);
  async function withdraw() {
    if (!(await confirm({ title: 'Retirer mon consentement ?', message: 'Votre empreinte sera supprimée immédiatement. Vos arrivées resteront vérifiées par les RH, sans reconnaissance du visage.', confirmLabel: 'Retirer', danger: true }))) return;
    try { await api('DELETE', '/users/me/face'); setNotice('Consentement retiré, empreinte supprimée'); void load(); } catch (e) { setError((e as Error).message); }
  }
  const pending = s?.request?.status === 'PENDING', rejected = !s?.enrolled && s?.request?.status === 'REJECTED';
  const state = !s ? null : s.enrolled ? { tone: 'ok' as const, tag: 'Validé', title: 'Votre visage est enregistré', text: `Validé le ${fr(s.enrolledAt!)}. Il est reconnu à chaque pointage.` }
    : pending ? { tone: 'warn' as const, tag: 'En attente', title: 'En attente de validation', text: `Envoyé le ${fr(s.request!.createdAt)}. Les RH vont le vérifier : vous serez notifié.` }
    : rejected ? { tone: 'danger' as const, tag: 'Refusé', title: 'Enregistrement refusé', text: s.request!.reviewNote ? `Motif : ${s.request!.reviewNote}. Vous pouvez le refaire.` : 'Vous pouvez le refaire.' }
    : { tone: 'neutral' as const, tag: 'Non enregistré', title: 'Votre visage n’est pas encore enregistré', text: 'Enregistrez-le pour que vos arrivées soient reconnues automatiquement.' };
  return <Page title="Mon visage" meta="Reconnaissance du visage au pointage">
    {error && <Notice tone="danger">{error}</Notice>}{notice && <Notice tone="ok">{notice}</Notice>}
    <Card title={state?.title ?? 'Mon visage'} meta={state ? <Tag tone={state.tone}>{state.tag}</Tag> : undefined}>
      {!s || !state ? <Loading /> : <div className="grid">
        <p style={{ margin: 0 }}>{state.text}</p>
        {s.enrolled && s.consentVersion && <small className="muted">Consentement accepté · version {s.consentVersion}</small>}
        <div className="feature-actions">
          {!s.enrolled && !pending && <Button icon="camera" onClick={() => { setNotice(''); setEnrolling(true); }}>{rejected ? 'Refaire l’enregistrement' : 'Enregistrer mon visage'}</Button>}
          <Button variant="secondary" onClick={() => setLetter(true)}>Lire la lettre de consentement</Button>
          {(s.enrolled || pending) && <Button variant="danger" onClick={() => void withdraw()}>Retirer mon consentement</Button>}
        </div>
      </div>}
    </Card>
    <Modal open={letter} title="Lettre de consentement" dismissible onClose={() => setLetter(false)}><ConsentLetter /></Modal>
    {enrolling && user && <FaceEnrollment self person={user} status={null} onClose={() => setEnrolling(false)} onChanged={(_, m) => { setNotice(m); void load(); }} />}
    {dialog}
  </Page>;
}

const feature: Feature = { path: 'visage', label: 'Mon visage', order: 52, roles: ['HR', 'COORDINATOR', 'MEMBER'], Component: MyFacePage };
export default feature;
