// Formes des thèmes de fête (chemins SVG), partagées par le web et l'app : mêmes dessins partout.
// Repère commun : boîte 24 × 24 centrée en (12, 12), sauf mention contraire.

const f = (n: number) => n.toFixed(2);

/** Flocon à six branches (trait, pas de remplissage). */
export const FLAKE_PATH = (() => {
  let d = '';
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3, p = (r: number, da = 0) => `${f(12 + r * Math.cos(a + da))} ${f(12 + r * Math.sin(a + da))}`;
    d += `M12 12 L${p(10)} M${p(5.5)} L${p(8.2, 0.42)} M${p(5.5)} L${p(8.2, -0.42)} M${p(3)} L${p(4.6, 0.6)} M${p(3)} L${p(4.6, -0.6)} `;
  }
  return d.trim();
})();

/** Étoile à `points` branches (rempli). */
export function starPath(points: number, outer = 11, inner = 4.5, cx = 12, cy = 12): string {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer, a = (i * Math.PI) / points - Math.PI / 2;
    d += `${i ? 'L' : 'M'}${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))} `;
  }
  return `${d}Z`;
}
/** Étincelle à 4 branches fines (cierge magique, scintillement). */
export const SPARKLE_PATH = 'M12 0 C12.8 8 16 11.2 24 12 C16 12.8 12.8 16 12 24 C11.2 16 8 12.8 0 12 C8 11.2 11.2 8 12 0 Z';
export const STAR5_PATH = starPath(5, 11, 4.6);
export const STAR8_PATH = starPath(8, 11, 6.2);

/** Engrenage (rempli, avec trou central : règle evenodd). */
export function gearPath(teeth = 10, outer = 11, depth = 2.4, hole = 3.6, cx = 12, cy = 12): string {
  let d = '';
  const step = (Math.PI * 2) / teeth, r1 = outer - depth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step, pts: [number, number][] = [[r1, a], [outer, a + step * 0.18], [outer, a + step * 0.5], [r1, a + step * 0.68]];
    for (const [r, t] of pts) d += `${d ? 'L' : 'M'}${f(cx + r * Math.cos(t))} ${f(cy + r * Math.sin(t))} `;
  }
  return `${d}Z M${f(cx + hole)} ${cy} A${hole} ${hole} 0 1 0 ${f(cx - hole)} ${cy} A${hole} ${hole} 0 1 0 ${f(cx + hole)} ${cy} Z`;
}
export const GEAR_PATH = gearPath();

/** Croissant de lune tourné vers la droite (rempli). */
export const CRESCENT_PATH = 'M15 2.5 A10 10 0 1 0 15 21.5 A8 8 0 1 1 15 2.5 Z';

/** Pétale (goutte arrondie, pointe en haut). */
export const PETAL_PATH = 'M12 2 C17 7 18 14 12 22 C6 14 7 7 12 2 Z';

/** Flamme de bougie (boîte 24 × 24, base en bas). */
export const FLAME_PATH = 'M12 1 C15 6 19 10 19 15 C19 19.5 15.8 23 12 23 C8.2 23 5 19.5 5 15 C5 11.5 8 9.5 9 6 C10 8 10.5 9 11.5 9.5 C11.5 6.5 11.5 4 12 1 Z';
export const FLAME_CORE_PATH = 'M12 11 C13.8 13.5 15 15.5 15 17.5 C15 19.6 13.6 21 12 21 C10.4 21 9 19.6 9 17.5 C9 15.5 10.4 13.6 12 11 Z';

/** Lanterne orientale (boîte 24 × 36) : anneau, chapeau, corps à fenêtres, pied. */
export const LANTERN_BODY_PATH = 'M7 9 L17 9 L19.5 14 L19.5 25 L17 30 L7 30 L4.5 25 L4.5 14 Z';
export const LANTERN_CAP_PATH = 'M6 9 L18 9 L15.5 5 L8.5 5 Z M10.5 5 L13.5 5 L13 3 L11 3 Z';
export const LANTERN_FOOT_PATH = 'M8 30 L16 30 L14.5 33 L9.5 33 Z';
export const LANTERN_WINDOWS_PATH = 'M8 14 L11 14 L11 25 L8 25 Z M13 14 L16 14 L16 25 L13 25 Z';

/* ---------- Outils ---------- */
export type Pt = readonly [number, number];
/** `n` points régulièrement espacés le long d'une ligne brisée. */
export function along(line: Pt[], n: number): Pt[] {
  const seg = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]));
  const total = seg.reduce((a, b) => a + b, 0), out: Pt[] = [];
  for (let k = 0; k < n; k++) {
    let t = (total * k) / (n - 1), i = 0;
    while (i < seg.length - 1 && t > seg[i]!) { t -= seg[i]!; i++; }
    const a = line[i]!, b = line[i + 1]!, u = seg[i] ? Math.min(1, t / seg[i]!) : 0;
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return out;
}
