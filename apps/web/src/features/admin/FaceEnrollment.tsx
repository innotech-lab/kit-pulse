// V2-L4 : enregistrement du visage chez l'admin. Seule l'empreinte est gardee ; les photos ne sont jamais stockees.
import { useEffect, useRef, useState } from 'react';
import { FACE_CONSENT_ACCEPT, FACE_CONSENT_TEXT, FACE_CONSENT_TITLE, FACE_CONSENT_VERSION, type FaceStatus, type User } from '@kit-pulse/contracts';
import { FaceGuide } from '../../ui/FaceGuide.tsx';
import { api } from '../../core/api.ts';
import { Button, Icon, Modal, Notice, Tag, useConfirm } from '../../ui/components.tsx';
import { useHeadPose } from '../../ui/headPose.ts';

/** Seuils de la prise automatique : de face |yaw| < 0,1 ; de cote |yaw| >= 0,22 ; tenus pendant N analyses (~200 ms chacune). */
const FRONT = 0.1, SIDE = 0.22, PROFILE = 0.75, ROLL_MAX = 11, HOLD_FRONT = 3, HOLD_SIDE = 2;

const SHOTS = [
  { label: 'De face', hint: 'Regardez droit vers la caméra' },
  { label: 'Un peu à gauche', hint: 'Tournez légèrement la tête vers la gauche' },
  { label: 'Un peu à droite', hint: 'Tournez légèrement la tête vers la droite' },
  { label: 'De face, sans lunettes', hint: 'Retirez vos lunettes si possible, regardez la caméra' },
];

/** Lettre de consentement (même texte que l'app mobile et le serveur). */
export function ConsentLetter() {
  return <div className="face-letter"><h3>{FACE_CONSENT_TITLE}</h3>{FACE_CONSENT_TEXT.map((p) => <div key={p.heading}><strong>{p.heading}</strong><p>{p.body}</p></div>)}<small className="muted">Version {FACE_CONSENT_VERSION}</small></div>;
}

/** self : la personne enregistre son propre visage (lettre acceptée, validation par les RH). Sinon : l'admin, avec accord écrit. */
export function FaceEnrollment({ person, status, onClose, onChanged, self = false }: { person: User; status: FaceStatus | null; onClose: () => void; onChanged: (status: FaceStatus | null, message: string) => void; self?: boolean }) {
  const [step, setStep] = useState<'consent' | 'guide' | 'shoot'>('consent');
  const guided = step === 'shoot';
  const video = useRef<HTMLVideoElement>(null);
  const [photos, setPhotos] = useState<(string | null)[]>([null, null, null, null]);
  const [consent, setConsent] = useState(false);
  const [camera, setCamera] = useState<'asking' | 'ready' | 'error'>('asking');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [flash, setFlash] = useState(false);
  const { confirm, dialog } = useConfirm();
  const [auto, setAuto] = useState(true);
  const firstSide = useRef<number | null>(null);
  const hold = useRef(0);

  useEffect(() => {
    if (!guided) return;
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
  }, [attempt, guided]);

  const current = photos.findIndex((p) => p === null);
  const done = photos.filter(Boolean).length;
  const shot = current >= 0 ? SHOTS[current]! : null;
  const pose = useHeadPose(video, consent && camera === 'ready' && current >= 0 && !busy);
  /** La photo en cours attend-elle cette position de tete ? Photo 3 = l'autre cote que la photo 2 (independant du miroir). */
  const wanted = (yaw: number) => current === 0 || current === 3 ? Math.abs(yaw) < FRONT
    : current === 1 ? Math.abs(yaw) >= SIDE : Math.abs(yaw) >= SIDE && firstSide.current !== null && Math.sign(yaw) !== firstSide.current;
  const tilted = pose.roll !== null && Math.abs(pose.roll) > ROLL_MAX, profile = pose.yaw !== null && Math.abs(pose.yaw) > PROFILE;
  const inPosition = pose.found && pose.yaw !== null && current >= 0 && !tilted && !profile && wanted(pose.yaw);

  function capture() {
    const v = video.current;
    if (!v?.videoWidth || !v.videoHeight || current < 0) { setError('La caméra n’est pas encore prête.'); return; }
    const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = Math.round(v.videoHeight / v.videoWidth * 480);
    const context = canvas.getContext('2d');
    if (!context) { setError('Capture impossible.'); return; }
    context.drawImage(v, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.72);
    if (current === 1 && pose.yaw !== null) firstSide.current = Math.sign(pose.yaw) || 1;
    hold.current = 0;
    setPhotos((prev) => prev.map((p, i) => (i === current ? data : p))); setError('');
    setFlash(true); setTimeout(() => setFlash(false), 180);
  }
  const retake = (i: number) => { if (i <= 1) firstSide.current = null; hold.current = 0; setPhotos((prev) => prev.map((p, j) => (j === i ? null : p))); setError(''); };
  // Prise automatique : la position doit etre tenue quelques analyses de suite (evite les photos floues en plein mouvement).
  useEffect(() => {
    if (!auto || !consent || busy || current < 0) { hold.current = 0; return; }
    hold.current = inPosition ? hold.current + 1 : 0;
    if (hold.current >= (current === 0 || current === 3 ? HOLD_FRONT : HOLD_SIDE)) capture();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pose]);
  async function save() {
    setBusy(true); setError('');
    try {
      if (self) { await api('POST', '/users/me/face', { body: { photos: photos.filter(Boolean), consentVersion: FACE_CONSENT_VERSION } }); onChanged(null, 'Visage envoyé aux RH : vous serez notifié de leur validation'); onClose(); return; }
      const result = await api<FaceStatus>('POST', `/users/${person.id}/face`, { body: { photos: photos.filter(Boolean), consent } }); onChanged(result, 'Visage enregistré'); onClose();
    }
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
      title={self ? 'Enregistrer mon visage' : `Enregistrer le visage de ${person.fullName}`}
      meta={status?.enrolled ? `Déjà enregistré${status.enrolledBy ? ` par ${status.enrolledBy}` : ''} · un nouvel enregistrement remplacera l’empreinte actuelle` : 'Quatre photos, en pleine lumière'}
      footer={step === 'consent' ? <>
        {!self && status?.enrolled && <Button variant="ghost" icon="trash" disabled={busy} onClick={() => void remove()} className="push-left">Supprimer l’empreinte</Button>}
        <Button variant="secondary" disabled={busy} onClick={onClose}>Annuler</Button>
        <Button icon="chevronRight" disabled={!consent} onClick={() => setStep('guide')}>Continuer</Button>
      </> : step === 'guide' ? <>
        <Button variant="secondary" onClick={() => setStep('consent')}>Retour</Button>
        <Button icon="camera" onClick={() => setStep('shoot')}>J’ai compris, commencer</Button>
      </> : <>
        <Button variant="secondary" disabled={busy} onClick={onClose}>Annuler</Button>
        <Button icon="check" disabled={busy || !consent || done !== 4} onClick={() => void save()}>{busy ? 'Analyse du visage…' : self ? 'Envoyer aux RH' : 'Enregistrer le visage'}</Button>
      </>}>
      {error && <Notice tone="danger">{error}</Notice>}

      <div className="enroll-steps">{(['consent', 'guide', 'shoot'] as const).map((k, i) => <span key={k} className={step === k ? 'is-current' : (['consent', 'guide', 'shoot'].indexOf(step) > i ? 'is-done' : '')}>{i + 1}. {k === 'consent' ? 'Consentement' : k === 'guide' ? 'Comment faire' : 'Photos'}</span>)}</div>

      {step === 'consent' && <>
      {self && <ConsentLetter />}
      <label className={`enroll-consent${consent ? ' is-on' : ''}`}>
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={busy} />
        {self ? <span><strong>{FACE_CONSENT_ACCEPT}</strong><small>Version {FACE_CONSENT_VERSION} de la lettre ci-dessus.</small></span> : <span>
          <strong>La personne a donné son accord écrit</strong>
          <small>Seule une empreinte du visage (128 nombres) est conservée, jamais les photos. Elle est supprimée quand le compte est désactivé.</small>
        </span>}
      </label>
      </>}

      {step === 'guide' ? <div className="grid" style={{ justifyItems: 'center', gap: 12 }}>
        <h3 style={{ margin: 0 }}>Comment faire le scan</h3>
        <p className="muted" style={{ margin: 0, textAlign: 'center' }}>Quatre photos, la tête bien droite, juste un peu tournée. Elles se prennent toutes seules quand la position est bonne.</p>
        <FaceGuide size={220} />
      </div> : step === 'shoot' && <div className={`enroll${consent ? '' : ' is-locked'}`}>
        <div className={`enroll-stage${flash ? ' is-flash' : ''}`}>
          <video ref={video} muted playsInline autoPlay aria-label="Aperçu de la webcam" />
          <svg className="enroll-guide" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs><mask id="face-hole"><rect width="400" height="300" fill="white" /><ellipse cx="200" cy="146" rx="82" ry="106" fill="black" /></mask></defs>
            <rect width="400" height="300" fill="rgb(22 22 26 / 0.45)" mask="url(#face-hole)" />
            <ellipse cx="200" cy="146" rx="82" ry="106" fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="2" strokeDasharray="6 6" />
          </svg>
          {shot && camera === 'ready' && <div className={`enroll-cue${inPosition ? ' is-good' : ''}`}><span className="mono">{current + 1}/4</span>{auto && !pose.ready && !pose.failed ? 'Préparation de la détection…' : auto && pose.ready && !pose.found ? 'Placez votre visage dans le cadre' : auto && tilted ? 'Gardez la tête droite, sans l’incliner' : auto && profile ? 'Pas de profil : revenez un peu vers la caméra' : shot.hint}</div>}
          {auto && pose.ready && pose.yaw !== null && current >= 0 && <div className="enroll-gauge" aria-hidden="true">
            <span className={`enroll-gauge-zone ${current === 0 || current === 3 ? 'is-front' : 'is-side'}`} />
            <span className={`enroll-gauge-dot${inPosition ? ' is-good' : ''}`} style={{ left: `${50 - pose.yaw * 50}%` }} />
          </div>}
          {done === 4 && <div className="enroll-cue is-done"><Icon name="check" size={16} />Les quatre photos sont prêtes</div>}
          {camera === 'asking' && <div className="enroll-msg">Ouverture de la caméra…</div>}
          {camera === 'error' && <div className="enroll-msg is-error">Caméra indisponible ou accès refusé<Button size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>Réessayer</Button></div>}
          {!consent && <div className="enroll-msg">Cochez l’accord de la personne pour commencer</div>}
          <button type="button" className="enroll-shutter" aria-label={shot ? `Prendre la photo : ${shot.label}` : 'Photos terminées'}
            disabled={!consent || camera !== 'ready' || current < 0 || busy} onClick={capture}><span /></button>
        </div>

        <div className="enroll-side">
        <label className="enroll-auto"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Prise automatique{auto && pose.failed && <small> · indisponible, utilisez le bouton</small>}</label>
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
      </div>}
    </Modal>
    {dialog}
  </>;
}
