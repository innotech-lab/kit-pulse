// Guide animé avant le scan : un visage fait uniquement de points (on ne garde qu'une empreinte, pas la photo)
// montre les étapes — de face, un peu à gauche, un peu à droite, de face — puis les erreurs à éviter
// (tête inclinée, profil). Même jauge de rotation que pendant le scan.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, G, Line } from 'react-native-svg';
import { useTheme } from './ui';

type P = [number, number, number];
/** Nuage de points d'un visage : ovale du crâne, yeux, sourcils, nez, bouche (coordonnées 3D, visage vers +z). */
function facePoints(): P[] {
  const pts: P[] = [];
  // Surface du visage (demi-ellipsoïde avant).
  for (let lat = -1.1; lat <= 1.21; lat += 0.2) for (let lon = -1.3; lon <= 1.31; lon += 0.2) {
    const x = 0.78 * Math.sin(lon) * Math.cos(lat * 0.85), y = -1.05 * Math.sin(lat), z = 0.75 * Math.cos(lon) * Math.cos(lat * 0.85);
    pts.push([x, y, z]);
  }
  const ring = (cx: number, cy: number, rx: number, ry: number, n: number, z: number) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a), z]); } };
  ring(-0.3, -0.18, 0.13, 0.06, 12, 0.72); ring(0.3, -0.18, 0.13, 0.06, 12, 0.72);              // yeux
  for (let i = 0; i < 7; i++) { pts.push([-0.42 + i * 0.04, -0.36 - Math.sin(i / 2) * 0.02, 0.7]); pts.push([0.18 + i * 0.04, -0.37 + Math.sin(i / 2) * 0.02, 0.7]); } // sourcils
  for (let i = 0; i < 7; i++) pts.push([0, -0.1 + i * 0.06, 0.8 + i * 0.025]);                  // arête du nez
  for (let i = -2; i <= 2; i++) pts.push([i * 0.05, 0.3, 0.88]);                                // narines
  for (let i = 0; i <= 10; i++) { const t = -1 + i / 5; pts.push([t * 0.22, 0.55 + 0.04 * (1 - t * t), 0.72]); } // bouche
  return pts;
}

// Scénario : [yaw (degrés), roll (degrés), durée en ms, légende, erreur ?]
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
  const c = useTheme();
  const pts = useMemo(facePoints, []);
  const [pose, setPose] = useState({ yaw: 0, roll: 0, caption: SCRIPT[0]![3], bad: false });
  const t0 = useRef(Date.now());
  useEffect(() => {
    const total = SCRIPT.reduce((s, x) => s + x[2], 0);
    const id = setInterval(() => {
      let t = (Date.now() - t0.current) % total, i = 0;
      while (t > SCRIPT[i]![2]) { t -= SCRIPT[i]![2]; i++; }
      const from = SCRIPT[(i + SCRIPT.length - 1) % SCRIPT.length]!, to = SCRIPT[i]!;
      // Transition douce sur les 45 % premiers du segment, puis pose tenue.
      const k = Math.min(1, t / (to[2] * 0.45)), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      setPose({ yaw: from[0] + (to[0] - from[0]) * e, roll: from[1] + (to[1] - from[1]) * e, caption: to[3] || from[3], bad: to[4] && k > 0.6 });
    }, 33);
    return () => clearInterval(id);
  }, []);

  const yr = (pose.yaw * Math.PI) / 180, rr = (pose.roll * Math.PI) / 180, s = size * 0.36, cx = size / 2, cy = size / 2;
  const dots = pts.map(([x, y, z]) => {
    const x1 = x * Math.cos(yr) + z * Math.sin(yr), z1 = -x * Math.sin(yr) + z * Math.cos(yr);   // rotation gauche/droite
    const x2 = x1 * Math.cos(rr) - y * Math.sin(rr), y2 = x1 * Math.sin(rr) + y * Math.cos(rr);  // inclinaison
    return { x: cx + x2 * s, y: cy + y2 * s, z: z1 };
  }).filter((d) => d.z > -0.15).sort((a, b) => a.z - b.z);
  const dotColor = pose.bad ? c.danger : c.accent;
  const gauge = ((Math.max(-45, Math.min(45, pose.yaw)) + 45) / 90) * 100;

  return <View style={{ alignItems: 'center', gap: 12 }}>
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={cx} cy={cy} r={size * 0.47} fill={pose.bad ? c.dangerSoft : c.accentSoft} />
        <G>{dots.map((d, i) => <Circle key={i} cx={d.x} cy={d.y} r={1.2 + Math.max(0, d.z) * 1.6} fill={dotColor} opacity={0.25 + Math.max(0, d.z) * 0.85} />)}</G>
        {pose.bad && <G><Line x1={size * 0.78} y1={size * 0.12} x2={size * 0.92} y2={size * 0.26} stroke={c.danger} strokeWidth={5} strokeLinecap="round" /><Line x1={size * 0.92} y1={size * 0.12} x2={size * 0.78} y2={size * 0.26} stroke={c.danger} strokeWidth={5} strokeLinecap="round" /></G>}
      </Svg>
    </View>
    <Text style={{ color: pose.bad ? c.danger : c.text, fontSize: 17, fontWeight: '700', textAlign: 'center', minHeight: 24 }}>{pose.caption}</Text>
    <View style={{ width: size, gap: 4 }}>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.sunken }}>
        <View style={{ position: 'absolute', left: `${((-9 + 45) / 90) * 100}%`, width: `${(18 / 90) * 100}%`, top: 0, bottom: 0, borderRadius: 4, backgroundColor: c.okSoft }} />
        <View style={{ position: 'absolute', left: `${gauge}%`, top: -5, width: 18, height: 18, marginLeft: -9, borderRadius: 9, backgroundColor: '#fff', borderWidth: 3, borderColor: pose.bad ? c.danger : c.accent }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: c.muted, fontSize: 10 }}>Gauche</Text><Text style={{ color: c.muted, fontSize: 10 }}>Face</Text><Text style={{ color: c.muted, fontSize: 10 }}>Droite</Text></View>
    </View>
  </View>;
}
