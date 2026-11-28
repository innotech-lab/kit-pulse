// V2-L4 : enregistrement du visage chez l'admin. Seule l'empreinte est gardee ; les photos ne sont jamais stockees.
import { useEffect, useRef, useState } from 'react';
import type { FaceStatus, User } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import { Button, Icon, Modal, Notice, Tag, useConfirm } from '../../ui/components.tsx';

const SHOTS = [
  { label: 'De face', hint: 'Regardez droit vers la caméra' },
  { label: 'Un peu à gauche', hint: 'Tournez légèrement la tête vers la gauche' },
  { label: 'Un peu à droite', hint: 'Tournez légèrement la tête vers la droite' },
  { label: 'De face, sans lunettes', hint: 'Retirez vos lunettes si possible, regardez la caméra' },
];

export function FaceEnrollment({ person, status, onClose, onChanged }: { person: User; status: FaceStatus | null; onClose: () => void; onChanged: (status: FaceStatus, message: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [photos, setPhotos] = useState<(string | null)[]>([null, null, null, null]);
  const [consent, setConsent] = useState(false);
  const [camera, setCamera] = useState<'asking' | 'ready' | 'error'>('asking');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [flash, setFlash] = useState(false);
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

  const current = photos.findIndex((p) => p === null);
  const done = photos.filter(Boolean).length;
  const shot = current >= 0 ? SHOTS[current]! : null;

  function capture() {
    const v = video.current;
    if (!v?.videoWidth || !v.videoHeight || current < 0) { setError('La caméra n’est pas encore prête.'); return; }
    const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = Math.round(v.videoHeight / v.videoWidth * 480);
    const context = canvas.getContext('2d');
    if (!context) { setError('Capture impossible.'); return; }
    context.drawImage(v, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.72);
    setPhotos((prev) => prev.map((p, i) => (i === current ? data : p))); setError('');
    setFlash(true); setTimeout(() => setFlash(false), 180);
  }
  const retake = (i: number) => { setPhotos((prev) => prev.map((p, j) => (j === i ? null : p))); setError(''); };
  async function save() {
    setBusy(true); setError('');
    try { const result = await api<FaceStatus>('POST', `/users/${person.id}/face`, { body: { photos: photos.filter(Boolean), consent } }); onChanged(result, 'Visage enregistré'); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); } finally { setBusy(false); }
  }
  async function remove() {
    if (!(await confirm({ title: 'Supprimer l’empreinte faciale ?', message: `L’empreinte de ${person.fullName} sera supprimée. Ses prochaines arrivées seront « visage non enregistré ».`, confirmLabel: 'Supprimer', danger: true }))) return;
    setBusy(true); setError('');
    try { await api('DELETE', `/users/${person.id}/face`); onChanged({ enrolled: false, enrolledAt: null, enrolledBy: null, samples: 0 }, 'Empreinte supprimée'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Suppression impossible'); } finally { setBusy(false); }
  }

  return <>
    <Modal open size="lg" dismissible={false} onClose={() => { if (!busy) onClose(); }}
      title={`Enregistrer le visage de ${person.fullName}`}
      meta={status?.enrolled ? `Déjà enregistré${status.enrolledBy ? ` par ${status.enrolledBy}` : ''} · un nouvel enregistrement remplacera l’empreinte actuelle` : 'Quatre photos, en pleine lumière'}
      footer={<>
        {status?.enrolled && <Button variant="ghost" icon="trash" disabled={busy} onClick={() => void remove()} className="push-left">Supprimer l’empreinte</Button>}
        <Button variant="secondary" disabled={busy} onClick={onClose}>Annuler</Button>
        <Button icon="check" disabled={busy || !consent || done !== 4} onClick={() => void save()}>{busy ? 'Analyse du visage…' : 'Enregistrer le visage'}</Button>
      </>}>
      {error && <Notice tone="danger">{error}</Notice>}

      <label className={`enroll-consent${consent ? ' is-on' : ''}`}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={busy} />
        <span>
          <strong>La personne a donné son accord écrit</strong>
          <small>Seule une empreinte du visage (128 nombres) est conservée, jamais les photos. Elle est supprimée quand le compte est désactivé.</small>
        </span>
      </label>

      <div className={`enroll${consent ? '' : ' is-locked'}`}>
        <div className={`enroll-stage${flash ? ' is-flash' : ''}`}>
          <video ref={video} muted playsInline autoPlay aria-label="Aperçu de la webcam" />
          <svg className="enroll-guide" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs><mask id="face-hole"><rect width="400" height="300" fill="white" /><ellipse cx="200" cy="146" rx="82" ry="106" fill="black" /></mask></defs>
            <rect width="400" height="300" fill="rgb(22 22 26 / 0.45)" mask="url(#face-hole)" />
            <ellipse cx="200" cy="146" rx="82" ry="106" fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="2" strokeDasharray="6 6" />
          </svg>
          {shot && camera === 'ready' && <div className="enroll-cue"><span className="mono">{current + 1}/4</span>{shot.hint}</div>}
          {done === 4 && <div className="enroll-cue is-done"><Icon name="check" size={16} />Les quatre photos sont prêtes</div>}
          {camera === 'asking' && <div className="enroll-msg">Ouverture de la caméra…</div>}
          {camera === 'error' && <div className="enroll-msg is-error">Caméra indisponible ou accès refusé<Button size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Réessayer</Button></div>}
          {!consent && <div className="enroll-msg">Cochez l’accord de la personne pour commencer</div>}
          <button type="button" className="enroll-shutter" aria-label={shot ? `Prendre la photo : ${shot.label}` : 'Photos terminées'}
            disabled={!consent || camera !== 'ready' || current < 0 || busy} onClick={capture}><span /></button>
        </div>

        <ol className="enroll-shots">
          {SHOTS.map((s, i) => <li key={s.label} className={`${photos[i] ? 'is-taken' : ''}${i === current ? ' is-current' : ''}`}>
            <div className="enroll-thumb">
              {photos[i] ? <img src={photos[i]!} alt={`Photo ${i + 1} : ${s.label}`} /> : <span className="mono">{i + 1}</span>}
              {photos[i] && !busy && <button type="button" className="enroll-retake" onClick={() => retake(i)} aria-label={`Reprendre la photo ${s.label}`} title="Reprendre"><Icon name="refresh" size={14} /></button>}
            </div>
            <span className="enroll-label">{s.label}</span>
            {photos[i] ? <Tag tone="ok">Prise</Tag> : i === current ? <Tag tone="accent">En cours</Tag> : <Tag>À faire</Tag>}
          </li>)}
        </ol>
      </div>
    </Modal>
    {dialog}
  </>;
}
