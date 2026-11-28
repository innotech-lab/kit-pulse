import { useEffect, useRef, useState } from 'react';
import type { FaceStatus, User } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import { Button, Modal, Notice, useConfirm } from '../../ui/components.tsx';

const instructions = ['De face', 'Légèrement à gauche', 'Légèrement à droite', 'De face, sans lunettes si possible'];

export function FaceEnrollment({ person, status, onClose, onChanged }: { person: User; status: FaceStatus | null; onClose: () => void; onChanged: (status: FaceStatus, message: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [camera, setCamera] = useState<'asking' | 'ready' | 'error'>('asking');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { confirm, dialog } = useConfirm();
  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    setCamera('asking');
    if (!navigator.mediaDevices?.getUserMedia) { setCamera('error'); return; }
    void navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false }).then(async (result) => {
      if (cancelled) { result.getTracks().forEach((track) => track.stop()); return; }
      stream = result;
      if (video.current) { video.current.srcObject = result; await video.current.play(); }
      if (!cancelled) setCamera('ready');
    }).catch(() => { if (!cancelled) { stream?.getTracks().forEach((track) => track.stop()); setCamera('error'); } });
    return () => { cancelled = true; stream?.getTracks().forEach((track) => track.stop()); };
  }, [attempt]);
  function capture() {
    const v = video.current;
    if (!v?.videoWidth || !v.videoHeight || photos.length >= 4) { setError('La caméra n’est pas encore prête.'); return; }
    const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = Math.round(v.videoHeight / v.videoWidth * 480);
    const context = canvas.getContext('2d');
    if (!context) { setError('Capture impossible.'); return; }
    context.drawImage(v, 0, 0, canvas.width, canvas.height);
    setPhotos((previous) => [...previous, canvas.toDataURL('image/jpeg', 0.72)]); setError('');
  }
  async function save() {
    setBusy(true); setError('');
    try { const result = await api<FaceStatus>('POST', `/users/${person.id}/face`, { body: { photos, consent } }); onChanged(result, 'Visage enregistré'); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); } finally { setBusy(false); }
  }
  async function remove() {
    if (!(await confirm({ title: 'Supprimer l’empreinte faciale ?', message: `L’empreinte de ${person.fullName} sera supprimée.`, confirmLabel: 'Supprimer', danger: true }))) return;
    setBusy(true); setError('');
    try { await api('DELETE', `/users/${person.id}/face`); onChanged({ enrolled: false, enrolledAt: null, enrolledBy: null, samples: 0 }, 'Empreinte supprimée'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Suppression impossible'); } finally { setBusy(false); }
  }
  return <>
    <Modal open title={`Visage · ${person.fullName}`} size="lg" dismissible={false} onClose={() => { if (!busy) onClose(); }} footer={<><Button variant="secondary" disabled={busy} onClick={onClose}>Annuler</Button><Button disabled={busy || !consent || photos.length !== 4} onClick={() => void save()}>{busy ? 'Analyse en cours…' : 'Enregistrer le visage'}</Button></>}>
      {error && <Notice tone="danger">{error}</Notice>}
      {status?.enrolled && <div className="feature-actions"><span>Visage enregistré · {status.samples} photos</span><Button variant="danger" size="sm" disabled={busy} onClick={() => void remove()}>Supprimer l’empreinte</Button></div>}
      <label><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={busy} /> La personne a donné son accord écrit pour l’enregistrement de son visage</label>
      <p className="muted">Seule l’empreinte faciale est conservée. Les photos de cet enregistrement ne sont pas enregistrées sur le serveur.</p>
      <div className="grid grid-2"><div><video ref={video} muted playsInline autoPlay aria-label="Aperçu de la webcam" style={{ width: '100%', borderRadius: 'var(--r-ctl)', background: 'var(--n-900)' }} />{camera === 'asking' && <p>Ouverture de la caméra…</p>}{camera === 'error' && <><Notice tone="warn">Caméra indisponible ou accès refusé</Notice><Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Réessayer</Button></>}</div><div><strong>{photos.length < 4 ? `Photo ${photos.length + 1} sur 4 · ${instructions[photos.length]}` : 'Les quatre photos sont prêtes'}</strong><div className="feature-actions" style={{ marginTop: 'var(--s-3)' }}><Button icon="camera" variant="secondary" disabled={camera !== 'ready' || photos.length >= 4 || busy} onClick={capture}>Prendre la photo</Button><Button variant="ghost" disabled={!photos.length || busy} onClick={() => { setPhotos([]); setError(''); }}>Reprendre</Button></div><div className="grid grid-2" style={{ marginTop: 'var(--s-3)' }}>{photos.map((photo, index) => <img key={index} src={photo} alt={`Photo ${index + 1} : ${instructions[index]}`} style={{ width: '100%', borderRadius: 'var(--r-ctl)' }} />)}</div></div></div>
    </Modal>
    {dialog}
  </>;
}
