// Alain. Pointage (WEB-PUNCH-001/002) : une seule action proposee, la suivante ; frise de la journee ; semaine en cours.
import { useCallback, useEffect, useRef, useState } from 'react';
import { lateness, lateLabel, type AttendanceDay, type FaceCheckResult, type Punch, type PunchType } from '@kit-pulse/contracts';
import { api } from '../../core/api.ts';
import { defaultDeviceLabel, proveDevice } from '../../core/device.ts';
import { useHeadPose, type HeadPose } from '../../ui/headPose.ts';
import { useSession } from '../../core/session.tsx';
import type { Feature } from '../../core/feature.ts';
import { Clock, formatDuration, Button, Card, Icon, Modal, useConfirm, DayLine, DayScale, Empty, Loading, Notice, Page, Tag, minutesOf, useAutoRefresh } from '../../ui/components.tsx';

type Step = 'device' | 'geo' | 'send' | 'saved';
const STEPS: { key: Step; label: string }[] = [
  { key: 'device', label: 'Appareil reconnu' }, { key: 'geo', label: 'Position' }, { key: 'send', label: 'Envoi' }, { key: 'saved', label: 'Enregistré' },
];

/** Position du navigateur ; jamais bloquante : refus ou panne = signale a la RH. */
function locate(): Promise<{ geo: { lat: number; lng: number; accuracy: number } | null; geoError: 'DENIED' | 'UNAVAILABLE' | null }> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { resolve({ geo: null, geoError: 'UNAVAILABLE' }); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ geo: { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }, geoError: null }),
      (err) => resolve({ geo: null, geoError: err.code === err.PERMISSION_DENIED ? 'DENIED' : 'UNAVAILABLE' }),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    );
  });
}

/** Pointage sans agent : appareil (cle du navigateur), position, photo ; la RH valide l'arrivee. */
async function punch(type: PunchType, onStep: (s: Step) => void, photo: string | null, owner: string, frames: string[] = []): Promise<Punch> {
  onStep('device');
  const { nonce } = await api<{ nonce: string }>('POST', '/presence/challenge', { body: { type } });
  const proof = await proveDevice(nonce, defaultDeviceLabel(owner)).catch(() => ({ keyId: null, signature: null, fingerprint: null, privateMode: null }));
  onStep('geo');
  const where = await locate();
  onStep('send');
  const p = await api<Punch>('POST', '/presence/web-punch', { body: {
    type, nonce, deviceKeyId: proof.keyId, deviceSignature: proof.signature, fingerprint: proof.fingerprint, privateMode: proof.privateMode,
    geo: where.geo, geoError: where.geoError, photo: type === 'IN' ? photo : null, livenessFrames: type === 'IN' ? frames : [],
  } });
  onStep('saved');
  return p;
}

type CamState = 'off' | 'asking' | 'ready' | 'denied' | 'missing';
/** Webcam pour la photo d'arrivee. Rien n'est enregistre tant que l'on ne pointe pas. */
function useCamera(active: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CamState>('off');
  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) { setState('missing'); return; }
    setState('asking');
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false });
      stream.current = st;
      if (video.current) { video.current.srcObject = st; await video.current.play().catch(() => {}); }
      setState('ready');
    } catch (e) {
      const name = (e as DOMException).name;
      setState(name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'denied');
    }
  }, []);
  useEffect(() => {
    if (!active) return;
    void start();
    return () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setState('off'); };
  }, [active, start]);
  /** Image JPEG de 480 px de large, compressee (environ 30 a 60 Ko). */
  const capture = (w = 480, quality = 0.72) => {
    const v = video.current;
    if (!v || state !== 'ready' || !v.videoWidth) return null;
    const h = Math.round((v.videoHeight / v.videoWidth) * w);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(v, 0, 0, w, h);
    return c.toDataURL('image/jpeg', quality);
  };
  return { video, state, capture, retry: start };
}

/** Resultat de l'analyse du visage, montre a la personne avant l'envoi. */
const FACE_TEXT: Record<FaceCheckResult['verdict'], { tone: 'ok' | 'warn' | 'danger'; title: string; body: string }> = {
  MATCH: { tone: 'ok', title: 'Visage reconnu', body: 'Envoi de votre arrivée aux RH.' },
  NO_MATCH: { tone: 'danger', title: 'Visage non reconnu', body: 'Vérifiez la lumière et placez-vous bien de face, puis refaites. Vous pouvez aussi envoyer : les RH vérifieront.' },
  NO_FACE: { tone: 'warn', title: 'Aucun visage détecté', body: 'Placez votre visage dans le cadre, bien éclairé, puis refaites.' },
  LIVENESS_FAIL: { tone: 'warn', title: 'La tête n’a pas assez bougé', body: 'Refaites en tournant légèrement la tête quand c’est demandé.' },
  NO_TEMPLATE: { tone: 'warn', title: 'Visage pas encore enregistré', body: 'Passez à l’administration pour enregistrer votre visage. En attendant, envoyez : les RH vérifieront la photo.' },
  UNAVAILABLE: { tone: 'warn', title: 'Analyse indisponible pour le moment', body: 'Envoyez votre arrivée : les RH vérifieront la photo.' },
};
function FaceResultBanner({ result }: { result: FaceCheckResult }) {
  const t = FACE_TEXT[result.verdict];
  return <div className={`arrive-result is-${t.tone}`} role="status">
    <Icon name={t.tone === 'ok' ? 'check' : t.tone === 'danger' ? 'x' : 'alert'} size={20} />
    <div><strong>{t.title}{result.score !== null && result.verdict !== 'NO_FACE' ? ` · ${Math.round(result.score * 100)} %` : ''}</strong><span>{t.body}</span></div>
  </div>;
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' });
const dayName = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr', { weekday: 'long', day: 'numeric' });
function weekBounds() {
  const d = new Date(); const wd = d.getDay() || 7;
  const mon = new Date(d); mon.setDate(d.getDate() - wd + 1);
  const fri = new Date(mon); fri.setDate(mon.getDate() + 4);
  const f = (x: Date) => x.toLocaleDateString('en-CA');
  return { from: f(mon), to: f(fri) };
}
const DAY_TAG: Record<AttendanceDay['status'], { tone: 'ok' | 'warn' | 'danger' | 'neutral' | 'accent'; label: string }> = {
  PRESENT: { tone: 'ok', label: 'Présent' }, LATE: { tone: 'warn', label: 'En retard' }, ABSENT: { tone: 'danger', label: 'Absent' },
  HOLIDAY: { tone: 'neutral', label: 'Férié' }, OFF: { tone: 'neutral', label: 'Non travaillé' }, PENDING: { tone: 'neutral', label: 'À venir' }, LEAVE: { tone: 'accent', label: 'En congé' },
};

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { let t = 0; const tick = () => { setNow(new Date()); t = window.setTimeout(tick, 1000 - (Date.now() % 1000)); }; t = window.setTimeout(tick, 1000 - (Date.now() % 1000)); return () => window.clearTimeout(t); }, []);
  return now;
}

function PunchPage() {
  const { user } = useSession();
  const now = useNow();
  const [today, setToday] = useState<{ workDate: string; punches: Punch[]; next: PunchType } | null>(null);
  const [week, setWeek] = useState<AttendanceDay[] | null>(null);
  const [schedule, setSchedule] = useState<{ weekday: number; startTime: string; graceMinutes?: number }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<string | null>(null);
  const [capture, setCapture] = useState<{ phase: 'capture' | 'analysing' | 'result' | 'sending' | 'sent'; photo: string | null; frames: string[]; result: FaceCheckResult | null; run: number; sentAt?: string } | null>(null);
  const { confirm, dialog } = useConfirm();
  const [step, setStep] = useState<Step | null>(null);
  const [done, setDone] = useState<Punch | null>(null);

  const load = useCallback(() => {
    const { from, to } = weekBounds();
    api<{ workDate: string; punches: Punch[]; next: PunchType }>('GET', '/presence/me/today').then(setToday).catch((e: Error) => setError(e.message));
    api<AttendanceDay[]>('GET', `/attendance/me?from=${from}&to=${to}`).then(setWeek).catch(() => setWeek([]));
    api<{ weekday: number; startTime: string; graceMinutes?: number }[]>('GET', '/attendance/schedule').then(setSchedule).catch(() => setSchedule([]));
  }, []);
  useEffect(load, [load]);
  useAutoRefresh(load);

  /** Envoi du pointage a la RH (apres l'analyse du visage pour une arrivee). */
  async function send(type: PunchType, photo: string | null = null, frames: string[] = []) {
    setBusy(true); setError(''); setDone(null);
    try {
      const p = await punch(type, setStep, photo, user?.fullName ?? 'moi', frames);
      setDone(p); load();
      setCapture((c) => (c ? { ...c, phase: 'sent', sentAt: p.at } : c));
    }
    catch (e) { setError((e as Error).message); setStep(null); setCapture((c) => (c ? { ...c, phase: 'result' } : c)); }
    finally { setBusy(false); }
  }
  async function go(type: PunchType) {
    if (type === 'OUT') {
      const since = firstIn ? Math.round((Date.now() - new Date(firstIn).getTime()) / 60_000) : null;
      const recent = since !== null && since < 30;
      if (!(await confirm({ title: 'Pointer votre départ maintenant ?', message: recent ? `Attention : vous avez pointé votre arrivée il y a ${formatDuration(since)}.` : 'Votre journée sera marquée comme terminée à cette heure.', confirmLabel: 'Pointer mon départ', danger: recent }))) return;
      void send('OUT'); return;
    }
    if (isReturn) { void send('IN'); return; }
    setError(''); setDone(null); setStep(null);
    setCapture({ phase: 'capture', photo: null, frames: [], result: null, run: Date.now() });
  }

  const valid = today?.punches.filter((p) => p.reviewStatus !== 'REJECTED') ?? [];
  const ins = valid.filter((p) => p.type === 'IN');
  const outs = valid.filter((p) => p.type === 'OUT');
  const firstIn = ins[0]?.at ?? null;
  const lastOut = today?.next === 'IN' && outs.length ? outs[outs.length - 1]!.at : null;
  const lateInfo = today ? lateness({ now, schedule, day: week?.find((d) => d.workDate === today.workDate) ?? null, firstIn }) : null;
  const late = lateInfo?.kind === 'arrived' || (firstIn ? minutesOf(firstIn) > 8 * 60 + 10 && !schedule.length : false);
  const next = today?.next ?? 'IN';
  /** Apres un depart : simple retour (sans photo ni validation RH). */
  const isReturn = next === 'IN' && ins.length > 0;
  const cam = useCamera(!!capture);
  const pose = useHeadPose(cam.video, !!capture && capture.phase === 'capture' && cam.state === 'ready');
  const poseRef = useRef(pose);
  poseRef.current = pose;
  /** Attend que la tete tienne une position pendant `hold` analyses ; abandonne apres 6 s. */
  const waitPose = (ok: (q: HeadPose) => boolean, hold: number) => new Promise<boolean>((resolve) => {
    let n = 0; const until = Date.now() + 6000;
    const tick = () => { n = ok(poseRef.current) ? n + 1 : 0; if (n >= hold) resolve(true); else if (Date.now() > until) resolve(false); else setTimeout(tick, 200); };
    tick();
  });
  // Sequence guidee des que la camera est prete : photo de face, tete tournee, retour de face ; puis analyse du visage.
  const runRef = useRef(0);
  useEffect(() => {
    if (!capture || capture.phase !== 'capture' || cam.state !== 'ready' || runRef.current === capture.run) return;
    runRef.current = capture.run;
    const run = capture.run;
    void (async () => {
      const front = (q: HeadPose) => q.found && q.yaw !== null && Math.abs(q.yaw) < 0.12;
      const side = (q: HeadPose) => q.found && q.yaw !== null && Math.abs(q.yaw) >= 0.22;
      await new Promise((res) => setTimeout(res, 600)); // laisse la detection demarrer
      const guided = poseRef.current.ready && !poseRef.current.failed;
      setLive('Regardez la caméra');
      if (guided) await waitPose(front, 2);
      const photo = cam.capture();
      if (!photo) { setLive(null); setCapture(null); setError('La photo n’a pas pu être prise. Autorisez la webcam, puis réessayez.'); return; }
      const frames: string[] = [];
      setLive('Tournez légèrement la tête sur le côté');
      if (guided && await waitPose(side, 1)) {
        const f1 = cam.capture(320, 0.6); if (f1) frames.push(f1);
        setLive('Revenez de face');
        if (await waitPose(front, 1)) { const f2 = cam.capture(320, 0.6); if (f2) frames.push(f2); }
      } else {
        for (let i = 0; i < 4; i++) { await new Promise((res) => setTimeout(res, 500)); const f = cam.capture(320, 0.6); if (f) frames.push(f); }
      }
      setLive(null);
      if (runRef.current !== run) return;
      setCapture((c) => (c && c.run === run ? { ...c, phase: 'analysing', photo, frames } : c));
      const result = await api<FaceCheckResult>('POST', '/presence/face-check', { body: { photo, livenessFrames: frames } })
        .catch(() => ({ verdict: 'UNAVAILABLE' as const, score: null }));
      if (runRef.current !== run) return;
      if (result.verdict === 'MATCH') { setCapture((c) => (c ? { ...c, phase: 'sending', result } : c)); void send('IN', photo, frames); }
      else setCapture((c) => (c ? { ...c, phase: 'result', result } : c));
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capture?.run, capture?.phase, cam.state]);
  const stepIndex = step ? STEPS.findIndex((s) => s.key === step) : -1;

  return (
    <Page title="Pointage" meta={now.toLocaleDateString('fr', { weekday: 'long', day: 'numeric', month: 'long' })}>
      <section className="card punch-hero">
        <div className="punch-top">
          <div>
            <div className="punch-clock num"><Clock now={now} /></div>
            <p className="muted">
              {!today ? 'Lecture de vos pointages…'
                : !firstIn ? 'Pas encore pointé aujourd’hui'
                : next === 'OUT' ? `Arrivé à ${hhmm(firstIn)}${lateInfo?.kind === 'arrived' ? ` · ${lateLabel(lateInfo.minutes)} de retard` : ' · à l’heure'}`
                : `Journée terminée à ${hhmm(lastOut ?? firstIn)}`}
            </p>
          </div>
          <div className="punch-action">
            <Button size="lg" icon={next === 'IN' ? 'login' : 'logout'} disabled={busy || !today || !!capture} onClick={() => void go(next)}>
              {busy && !capture ? 'Vérification…' : next === 'OUT' ? 'Pointer mon départ' : isReturn ? 'Pointer mon retour' : 'Pointer mon arrivée'}
            </Button>
            <small>{next === 'OUT' ? 'Appareil et position vérifiés au départ' : isReturn ? 'Retour après une pause : pas de photo' : 'Une photo de votre visage sera prise, puis vérifiée par les RH'}</small>
          </div>
        </div>
        <div className="punch-ribbon">
          <DayLine firstIn={firstIn} lastOut={lastOut} late={late} now label="Ma journée" />
          <DayScale />
        </div>
        {(busy || done || step) && <ol className="punch-steps" aria-label="Étapes du pointage">
          {STEPS.map((s, i) => <li key={s.key} className={i < stepIndex || (done && i <= stepIndex) ? 'is-done' : i === stepIndex ? 'is-current' : ''}>{s.label}</li>)}
        </ol>}
        {done && <Notice tone="ok">{done.type === 'IN' ? 'Arrivée' : 'Départ'} enregistré à {hhmm(done.at)}{done.type === 'IN' ? ' · en attente de validation par les RH' : ''}</Notice>}
        {lateInfo && (() => {
          const ok = lateInfo.kind === 'arrived' && lateInfo.justified, pending = lateInfo.kind === 'arrived' && lateInfo.justificationPending;
          const canJustify = lateInfo.kind === 'arrived' && !lateInfo.justified && !lateInfo.justificationPending;
          return <div className={`late-card${ok ? ' is-ok' : ''}${lateInfo.kind === 'running' ? ' is-live' : ''}`} role="status">
            <span className="late-icon" aria-hidden="true"><Icon name="clock" /></span>
            <div className="late-text">
              <small>{lateInfo.kind === 'running' ? 'Retard en cours' : ok ? 'Retard justifié' : pending ? 'Justification en attente' : 'Retard à justifier'}</small>
              <strong>{lateInfo.kind === 'running' ? <>Vous êtes en retard de <b>{lateLabel(lateInfo.minutes)}</b></> : <>Arrivé avec <b>{lateLabel(lateInfo.minutes)}</b> de retard</>}</strong>
              <span>{lateInfo.kind === 'running' ? `La journée commençait à ${lateInfo.start}. Pointez votre arrivée dès que vous êtes là.` : ok ? `Début à ${lateInfo.start} · les RH ont accepté votre justification.` : pending ? `Début à ${lateInfo.start} · les RH vont examiner votre justification.` : `La journée commençait à ${lateInfo.start}.`}</span>
            </div>
            {canJustify && <a className="late-action" href={`#attendance/justify/LATE/${today?.workDate ?? ''}`}>Justifier<Icon name="chevronRight" /></a>}
          </div>;
        })()}
        {error && <Notice tone="danger">{error}</Notice>}
      </section>

      <Modal open={!!capture} size="md" dismissible={false} onClose={() => { if (capture?.phase !== 'sending' && capture?.phase !== 'analysing') { runRef.current = 0; setLive(null); setCapture(null); } }}
        title="Pointer mon arrivée" meta={now.toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' })}
        footer={capture?.phase === 'sent' ? <Button icon="check" onClick={() => setCapture(null)}>Fermer</Button> : capture?.phase === 'result' ? <>
          <Button variant="secondary" onClick={() => { runRef.current = 0; setCapture(null); }}>Annuler</Button>
          {capture.result?.verdict !== 'NO_TEMPLATE' && capture.result?.verdict !== 'UNAVAILABLE' && <Button variant="secondary" icon="refresh" onClick={() => setCapture({ phase: 'capture', photo: null, frames: [], result: null, run: Date.now() })}>Refaire</Button>}
          <Button icon="check" disabled={busy} onClick={() => capture.photo && void send('IN', capture.photo, capture.frames)}>{busy ? 'Envoi…' : 'Envoyer quand même'}</Button>
        </> : undefined}>
        {capture && <div className="arrive">
          <div className={`arrive-stage is-${capture.phase}`}>
            {capture.phase === 'capture' ? <video ref={cam.video} muted playsInline aria-label="Aperçu de la webcam" />
              : capture.photo && <img src={capture.photo} alt="Photo prise pour le pointage" />}
            {capture.phase === 'capture' && <svg className="enroll-guide" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              <defs><mask id="arrive-hole"><rect width="400" height="300" fill="white" /><ellipse cx="200" cy="146" rx="82" ry="106" fill="black" /></mask></defs>
              <rect width="400" height="300" fill="rgb(22 22 26 / 0.4)" mask="url(#arrive-hole)" />
              <ellipse cx="200" cy="146" rx="82" ry="106" fill="none" stroke="white" strokeOpacity="0.85" strokeWidth="2" strokeDasharray="6 6" />
            </svg>}
            {capture.phase === 'capture' && live && <div className="enroll-cue">{live}</div>}
            {capture.phase === 'capture' && cam.state !== 'ready' && <div className="enroll-msg">
              {cam.state === 'denied' ? <>La webcam est bloquée pour ce site. Cliquez sur l’icône de caméra (ou le cadenas) à gauche de l’adresse, choisissez « Autoriser », puis <button type="button" className="link-btn" onClick={() => void cam.retry()}>réessayez</button>.</>
                : cam.state === 'missing' ? <>Aucune webcam détectée. <button type="button" className="link-btn" onClick={() => void cam.retry()}>Réessayer</button></> : 'Ouverture de la webcam…'}
            </div>}
            {capture.phase === 'sent' && <div className="arrive-busy is-sent"><span className="arrive-check"><Icon name="check" size={28} /></span>Arrivée envoyée aux RH</div>}
            {(capture.phase === 'analysing' || capture.phase === 'sending') && <div className="arrive-busy"><span className="arrive-spinner" />{capture.phase === 'analysing' ? 'Analyse du visage…' : 'Envoi aux RH…'}</div>}
          </div>
          {capture.phase === 'sent' && <div className="arrive-result is-ok" role="status"><Icon name="check" size={20} /><div><strong>Arrivée enregistrée à {capture.sentAt ? hhmm(capture.sentAt) : '—'}</strong><span>Elle compte déjà dans votre journée. Les RH vont la valider.</span></div></div>}
          {capture.result && <FaceResultBanner result={capture.result} />}
          {capture.phase === 'capture' && <p className="muted arrive-note">Suivez les consignes sur l’image : la photo part toute seule.</p>}
          {capture.phase === 'result' && error && <Notice tone="danger">{error}</Notice>}
        </div>}
      </Modal>
      {dialog}

      <div className="split">
        <Card title="Cette semaine" meta={week ? `${week.filter((d) => d.status === 'PRESENT' || d.status === 'LATE').length} jours pointés` : undefined}>
          {!week ? <Loading /> : week.length === 0 ? <Empty title="Aucune journée cette semaine" /> :
            <div className="week">{week.map((d) => <div key={d.workDate} className="week-row">
              <span className="week-day">{dayName(d.workDate)}</span>
              <DayLine early={d.minutesEarly} after={d.minutesAfter} firstIn={d.firstIn} lastOut={d.lastOut} late={d.status === 'LATE'} now={d.status === 'PENDING'} />
              <span className="week-times mono">{d.firstIn ? hhmm(d.firstIn) : '--:--'} – {d.lastOut ? hhmm(d.lastOut) : d.missingOut ? 'oubli' : '--:--'}</span>
              <Tag tone={DAY_TAG[d.status].tone}>{DAY_TAG[d.status].label}{d.status === 'LATE' ? ` ${formatDuration(d.minutesLate)}` : ''}</Tag>
            </div>)}</div>}
        </Card>
        <Card title="Pointages du jour" meta={today ? `${today.punches.length}` : undefined}>
          {!today ? <Loading /> : today.punches.length === 0 ? <Empty title="Aucun pointage aujourd’hui">Votre arrivée apparaîtra ici</Empty> :
            <ul className="feature-list">{today.punches.map((p) => <li key={p.id} className="punch-item">
              <span className="mono">{hhmm(p.at)}</span><span>{p.type === 'IN' ? 'Arrivée' : 'Départ'}</span>
              {p.reviewStatus === 'REJECTED' ? <Tag tone="danger">Refusée par les RH</Tag> : p.reviewStatus === 'PENDING' ? <Tag tone="warn">À valider par les RH</Tag>
                : p.source === 'MANUAL' ? <Tag tone="accent">Correction RH</Tag> : p.simulated ? <Tag>Simulé</Tag> : <Tag tone="ok">Routeur vérifié</Tag>}
              {p.reviewStatus === 'REJECTED' && p.reviewNote && <small style={{ gridColumn: '1 / -1' }}>Motif : {p.reviewNote}</small>}
            </li>)}</ul>}
        </Card>
      </div>
    </Page>
  );
}
const feature: Feature = { path: 'pointage', label: 'Pointage', order: 10, roles: ['HR', 'COORDINATOR', 'MEMBER'], Component: PunchPage };
export default feature;
