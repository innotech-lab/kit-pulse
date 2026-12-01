// Position de la tete en direct (navigateur), pour la prise automatique des photos d'enregistrement.
// Modeles legers face-api (detecteur « tiny » + points du visage « tiny », ~270 Ko), charges a la demande.
import { useEffect, useRef, useState, type RefObject } from 'react';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FaceApi = any;
let loading: Promise<FaceApi> | null = null;
function loadFaceApi(): Promise<FaceApi> {
  loading ??= (async () => {
    const faceapi = await import('@vladmandic/face-api/dist/face-api.esm.js');
    await faceapi.nets.tinyFaceDetector.loadFromUri('/models');
    await faceapi.nets.faceLandmark68TinyNet.loadFromUri('/models');
    return faceapi;
  })();
  return loading;
}

export interface HeadPose { ready: boolean; failed: boolean; found: boolean; yaw: number | null; roll: number | null }

/** Inclinaison de la tête : angle de la ligne des yeux, en degrés (0 = tête droite). */
function rollOf(points: { x: number; y: number }[]): number {
  const eyeL = points[36]!, eyeR = points[45]!;
  return (Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x) * 180) / Math.PI;
}

/** Rotation horizontale : position du nez entre les yeux, de -1 a +1 (meme calcul que le serveur). */
function yawOf(points: { x: number; y: number }[]): number {
  const eyeL = points[36]!, eyeR = points[45]!, nose = points[30]!;
  const mid = (eyeL.x + eyeR.x) / 2, half = Math.max(1, (eyeR.x - eyeL.x) / 2);
  return Math.max(-1, Math.min(1, (nose.x - mid) / half));
}

/** Analyse la video environ 5 fois par seconde tant que `active` est vrai. */
export function useHeadPose(video: RefObject<HTMLVideoElement | null>, active: boolean): HeadPose {
  const [pose, setPose] = useState<HeadPose>({ ready: false, failed: false, found: false, yaw: null, roll: null });
  const busy = useRef(false);
  useEffect(() => {
    if (!active) return;
    let stop = false, timer = 0;
    loadFaceApi().then((faceapi) => {
      if (stop) return;
      setPose((p) => ({ ...p, ready: true }));
      const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 });
      const tick = async () => {
        if (stop) return;
        const v = video.current;
        if (v && v.readyState >= 2 && !busy.current) {
          busy.current = true;
          try {
            const r = await faceapi.detectSingleFace(v, options).withFaceLandmarks(true);
            if (!stop) setPose({ ready: true, failed: false, found: !!r, yaw: r ? yawOf(r.landmarks.positions) : null, roll: r ? rollOf(r.landmarks.positions) : null });
          } catch { /* image pas encore prete : on reessaie */ } finally { busy.current = false; }
        }
        timer = window.setTimeout(tick, 200);
      };
      void tick();
    }).catch(() => { if (!stop) setPose({ ready: false, failed: true, found: false, yaw: null, roll: null }); });
    return () => { stop = true; window.clearTimeout(timer); };
  }, [active, video]);
  return pose;
}
