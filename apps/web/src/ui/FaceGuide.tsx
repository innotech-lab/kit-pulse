// Guide animé avant le scan : un visage fait uniquement de points (on ne garde qu'une empreinte, pas la photo)
// montre les étapes — de face, un peu à gauche, un peu à droite, de face — puis les erreurs à éviter
// (tête inclinée, profil). Même rendu que sur l'app mobile.
import { useEffect, useMemo, useRef, useState } from 'react';

type P = [number, number, number];
function facePoints(): P[] {
  const pts: P[] = [];
  for (let lat = -1.1; lat <= 1.21; lat += 0.2) for (let lon = -1.3; lon <= 1.31; lon += 0.2) {
    pts.push([0.78 * Math.sin(lon) * Math.cos(lat * 0.85), -1.05 * Math.sin(lat), 0.75 * Math.cos(lon) * Math.cos(lat * 0.85)]);
  }
  const ring = (cx: number, cy: number, rx: number, ry: number, n: number, z: number) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a), z]); } };
  ring(-0.3, -0.18, 0.13, 0.06, 12, 0.72); ring(0.3, -0.18, 0.13, 0.06, 12, 0.72);
  for (let i = 0; i < 7; i++) { pts.push([-0.42 + i * 0.04, -0.36 - Math.sin(i / 2) * 0.02, 0.7]); pts.push([0.18 + i * 0.04, -0.37 + Math.sin(i / 2) * 0.02, 0.7]); }
  for (let i = 0; i < 7; i++) pts.push([0, -0.1 + i * 0.06, 0.8 + i * 0.025]);
  for (let i = -2; i <= 2; i++) pts.push([i * 0.05, 0.3, 0.88]);
  for (let i = 0; i <= 10; i++) { const t = -1 + i / 5; pts.push([t * 0.22, 0.55 + 0.04 * (1 - t * t), 0.72]); }
  return pts;
}
const SCRIPT: [number, number, number, string, boolean][] = [
  [0, 0, 1300, 'Regardez la caméra, de face', false],
  [24, 0, 1400, 'Tournez légèrement la tête', false],
  [-24, 0, 1600, 'Puis de l’autre côté', false],
  [0, 0, 1300, 'Revenez de face', false],
  [0, 18, 1500, 'Ne penchez pas la tête', true],
  [0, 0, 700, '', false],
  [62, 0, 1500, 'Pas de profil : juste un peu tourné', true],
  [0, 0, 1000, 'La photo se prend toute seule', false],
];

export function FaceGuide({ size = 220 }: { size?: number }) {
  const pts = useMemo(facePoints, []);
  const [pose, setPose] = useState({ yaw: 0, roll: 0, caption: SCRIPT[0]![3], bad: false });
  const t0 = useRef(Date.now());
  useEffect(() => {
    const total = SCRIPT.reduce((s, x) => s + x[2], 0);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const id = window.setInterval(() => {
      let t = (Date.now() - t0.current) % total, i = 0;
      while (t > SCRIPT[i]![2]) { t -= SCRIPT[i]![2]; i++; }
      const from = SCRIPT[(i + SCRIPT.length - 1) % SCRIPT.length]!, to = SCRIPT[i]!;
      const k = reduce ? 1 : Math.min(1, t / (to[2] * 0.45)), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      setPose({ yaw: from[0] + (to[0] - from[0]) * e, roll: from[1] + (to[1] - from[1]) * e, caption: to[3] || from[3], bad: to[4] && k > 0.6 });
    }, 33);
    return () => window.clearInterval(id);
  }, []);
  const yr = (pose.yaw * Math.PI) / 180, rr = (pose.roll * Math.PI) / 180, s = size * 0.36, c = size / 2;
  const dots = pts.map(([x, y, z]) => {
    const x1 = x * Math.cos(yr) + z * Math.sin(yr), z1 = -x * Math.sin(yr) + z * Math.cos(yr);
    const x2 = x1 * Math.cos(rr) - y * Math.sin(rr), y2 = x1 * Math.sin(rr) + y * Math.cos(rr);
    return { x: c + x2 * s, y: c + y2 * s, z: z1 };
  }).filter((d) => d.z > -0.15).sort((a, b) => a.z - b.z);
  const color = pose.bad ? 'var(--danger)' : 'var(--accent)';
  const gauge = ((Math.max(-45, Math.min(45, pose.yaw)) + 45) / 90) * 100;
  return <div className="face-guide" role="img" aria-label="Exemple animé du scan du visage">
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={c} cy={c} r={size * 0.47} fill={pose.bad ? 'var(--danger-soft)' : 'var(--accent-soft)'} />
      {dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={1.2 + Math.max(0, d.z) * 1.6} fill={color} opacity={0.25 + Math.max(0, d.z) * 0.85} />)}
      {pose.bad && <g stroke="var(--danger)" strokeWidth="5" strokeLinecap="round"><line x1={size * 0.78} y1={size * 0.12} x2={size * 0.92} y2={size * 0.26} /><line x1={size * 0.92} y1={size * 0.12} x2={size * 0.78} y2={size * 0.26} /></g>}
    </svg>
    <strong className={pose.bad ? 'is-bad' : undefined}>{pose.caption}</strong>
    <div className="face-guide-gauge" style={{ width: size }}><span className="zone" /><span className={`dot${pose.bad ? ' is-bad' : ''}`} style={{ left: `${gauge}%` }} /></div>
    <div className="face-guide-labels" style={{ width: size }}><small>Gauche</small><small>Face</small><small>Droite</small></div>
  </div>;
}
