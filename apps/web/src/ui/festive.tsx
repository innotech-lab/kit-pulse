// Thème de fête (web) : couleurs, logo paré, neige ou confettis, éclat au pointage. Le serveur dit quelle fête est active.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Festive } from '@kit-pulse/contracts';
import { api } from '../core/api.ts';
import './festive.css';

const FestiveContext = createContext<Festive | null>(null);
/** Recharge le thème (après un changement dans l'admin). */
export const refreshFestive = () => dispatchEvent(new Event('kitpulse:festive'));
export const useFestive = () => useContext(FestiveContext);
const VARS = ['--accent', '--accent-hover', '--accent-ink', '--accent-soft', '--accent-2', '--now', '--bg', '--festive-hero-a', '--festive-hero-b'];

export function FestiveProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Festive | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => api<{ theme: Festive | null }>('GET', '/attendance/festive').then((r) => { if (live) setTheme(r.theme ?? null); }).catch(() => {});
    load();
    const t = window.setInterval(load, 30 * 60_000); // le thème change seul au bon jour, sans recharger la page
    addEventListener('kitpulse:festive', load);
    return () => { live = false; window.clearInterval(t); removeEventListener('kitpulse:festive', load); };
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (!theme) { delete root.dataset.festive; VARS.forEach((v) => root.style.removeProperty(v)); return; }
    const c = theme.colors;
    root.dataset.festive = theme.id;
    const values = [c.accent, c.accentInk, c.accentInk, c.accentSoft, c.accent2, c.accent2, c.bg, c.hero[0], c.hero[1]];
    VARS.forEach((v, i) => root.style.setProperty(v, values[i]!));
  }, [theme]);
  return <FestiveContext.Provider value={theme}>{children}<FestiveSky theme={theme} /></FestiveContext.Provider>;
}

const rand = (i: number, salt = 1) => { const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453; return x - Math.floor(x); };
const particleColor = (t: Festive, i: number) => t.particles === 'snow' ? ['#b9cce0', '#a8c0d8', '#cbd9e8'][i % 3]! : t.sparkle[i % t.sparkle.length]!;

/** Flocon à six branches (blanc, contour bleuté : visible sur fond clair). */
const FLAKE = (() => {
  let d = '';
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3, p = (r: number, da = 0) => `${(12 + r * Math.cos(a + da)).toFixed(2)} ${(12 + r * Math.sin(a + da)).toFixed(2)}`;
    d += `M12 12 L${p(10)} M${p(5.5)} L${p(8.2, 0.42)} M${p(5.5)} L${p(8.2, -0.42)} M${p(3)} L${p(4.6, 0.6)} M${p(3)} L${p(4.6, -0.6)} `;
  }
  return d;
})();
const FLAKE_URL = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='${FLAKE}' stroke='rgba(120,140,190,0.55)' stroke-width='2.6' stroke-linecap='round' fill='none'/><path d='${FLAKE}' stroke='white' stroke-width='1.3' stroke-linecap='round' fill='none'/><circle cx='12' cy='12' r='1.6' fill='white'/></svg>`)}")`;

/** Particules qui tombent sur toute la page (CSS seul ; coupé si l'utilisateur réduit les animations). */
function FestiveSky({ theme }: { theme: Festive | null }) {
  const flakes = useMemo(() => Array.from({ length: 30 }, (_, i) => {
    const near = i % 6 === 1, soft = i % 3 === 0;
    return { left: rand(i) * 100, size: near ? 22 + rand(i, 2) * 10 : soft ? 4 + rand(i, 2) * 4 : 10 + rand(i, 2) * 8, soft, duration: (near ? 11 : 16) + rand(i, 3) * 14, delay: -rand(i, 4) * 30, sway: 10 + rand(i, 5) * 34 };
  }), []);
  if (!theme) return null;
  const snow = theme.particles === 'snow';
  return <div className={`festive-sky is-${theme.particles}`} aria-hidden="true">{flakes.map((f, i) => <span key={i} className={snow ? (f.soft ? 'soft' : 'flake') : undefined}
    style={{ left: `${f.left}%`, width: snow || theme.particles === 'confetti' ? f.size * (snow ? 1 : 0.6) : undefined, height: theme.particles === 'confetti' ? f.size : snow ? f.size : undefined,
      background: snow ? (f.soft ? undefined : FLAKE_URL) : theme.particles === 'stars' ? 'transparent' : particleColor(theme, i), color: particleColor(theme, i),
      animationDuration: `${f.duration}s, ${f.duration / 3}s`, animationDelay: `${f.delay}s, ${f.delay}s`, ['--sway' as string]: `${f.sway}px` }}>{theme.particles === 'stars' ? '✦' : null}</span>)}</div>;
}

const BULB_COLORS = ['#f4c542', '#12c6e0', '#ff8fb1', '#ffffff', '#b9a6ff'];
/** Points de l'arc cyan de kithub.png (580 × 465), en pourcentage de l'image. */
const ARC = [[48, 152], [66, 126], [92, 106], [124, 92], [160, 84], [200, 80], [240, 82], [280, 90], [318, 102], [352, 116], [385, 130]].map(([x, y]) => [x! / 580 * 100, y! / 465 * 100] as const);

/** Fête d'une action réussie : les ampoules s'allument en vague. */
export function celebrate() { document.querySelectorAll('.bulbs').forEach((el) => { el.classList.remove('is-wave'); void (el as HTMLElement).offsetWidth; el.classList.add('is-wave'); }); }

/** Guirlande lumineuse (bandeau du haut). */
function Garland() {
  return <svg className="garland" viewBox="0 0 600 34" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 4 Q50 30 100 4 Q150 30 200 4 Q250 30 300 4 Q350 30 400 4 Q450 30 500 4 Q550 30 600 4" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" fill="none" vectorEffect="non-scaling-stroke" />
  </svg>;
}
function GarlandBulbs() {
  const pts: [number, number][] = [];
  for (let s = 0; s < 6; s++) for (let j = 1; j < 5; j++) { const t = j / 5; pts.push([((s + t) / 6) * 100, 4 + 4 * 13 * t * (1 - t)]); }
  return <div className="bulbs garland-bulbs" aria-hidden="true">{pts.map(([x, y], i) => <i key={i} style={{ left: `${x}%`, top: `${y}px`, ['--c' as string]: BULB_COLORS[i % BULB_COLORS.length], animationDelay: `${rand(i, 9) * 2}s`, ['--i' as string]: i }} />)}</div>;
}

/** Bandeau de fête en haut des pages : nuit étoilée, lune, guirlande, message, neige déposée. */
export function FestiveBanner() {
  const theme = useFestive();
  const stars = useMemo(() => Array.from({ length: 34 }, (_, i) => ({ x: rand(i, 21) * 100, y: 10 + rand(i, 22) * 70, s: rand(i, 23) })), []);
  if (!theme) return null;
  return <div className={`festive-banner is-${theme.id}`} role="note">
    {stars.map((st, i) => <span key={i} className={st.s > 0.8 ? 'star big' : 'star'} style={{ left: `${st.x}%`, top: `${st.y}%`, animationDelay: `${st.s * 3}s` }} aria-hidden="true" />)}
    {theme.id === 'noel' && <><span className="moon" aria-hidden="true" /><Garland /><GarlandBulbs /></>}
    <p><span aria-hidden="true">{theme.emoji}</span>{theme.greeting}</p>
    {theme.id === 'noel' && <svg className="snowcap" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10 V4 Q4 7 8 4 Q12 1 16 5 Q20 8 24 4 Q28 1 33 4 Q38 8 42 4 Q46 1 50 4 Q54 7 58 4 Q62 1 67 4 Q72 8 76 4 Q80 0 84 4 Q88 7 92 4 Q96 1 100 4 V10 Z" fill="var(--bg)" /></svg>}
  </div>;
}

/** Décor de la carte de pointage (Noël) : neige sur le bord et boules qui se balancent. */
export function HeroDecor() {
  const theme = useFestive();
  if (theme?.id !== 'noel') return null;
  return <div className="hero-decor" aria-hidden="true">
    <svg className="snowcap-top" viewBox="0 0 100 10" preserveAspectRatio="none"><path d="M0 0 H100 V4 Q96 8 92 5 Q88 2 84 6 Q80 10 76 6 Q72 2 67 5 Q62 8 58 4 Q54 1 50 5 Q46 9 42 5 Q38 2 33 5 Q28 9 24 5 Q20 2 16 6 Q12 10 8 5 Q4 2 0 5 Z" fill="#fff" /></svg>
    {[['70%', 26, '#d9a521'], ['78%', 44, '#12c6e0'], ['86%', 18, '#ff8fb1']].map(([left, len, color], i) => <span key={i} className="bauble" style={{ left: left as string, ['--len' as string]: `${len}px`, ['--c' as string]: color as string, animationDelay: `${i * 0.35}s` }} />)}
  </div>;
}

/** Décor du logo : ampoules sur l'arc (Noël), étincelles, guirlande. À placer dans un conteneur en position relative. */
export function LogoDecor() {
  const theme = useFestive();
  if (!theme) return null;
  if (theme.logo === 'bulbs') return <span className="bulbs logo-bulbs" aria-hidden="true">{ARC.map(([x, y], i) => <i key={i} style={{ left: `${x}%`, top: `${y}%`, ['--c' as string]: BULB_COLORS[i % BULB_COLORS.length], animationDelay: `${rand(i, 9) * 2}s`, ['--i' as string]: i }} />)}</span>;
  if (theme.logo === 'sparkles') return <>{[['-8%', '-38%', 0.42], ['84%', '-34%', 0.32], ['98%', '52%', 0.24], ['42%', '-46%', 0.2]].map(([x, y, k], i) =>
    <svg key={i} className="logo-decor is-sparkle" style={{ left: x as string, top: y as string, height: `${(k as number) * 100}%`, animationDelay: `${i * 0.4}s` }} viewBox="0 0 20 20" aria-hidden="true"><path d="M10 0 L12 8 L20 10 L12 12 L10 20 L8 12 L0 10 L8 8 Z" fill={theme.sparkle[i % theme.sparkle.length]} /></svg>)}</>;
  return <svg className="logo-decor is-garland" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
    <path d="M2 3 Q50 22 98 3" stroke={theme.colors.accent} strokeWidth="1" fill="none" />
    {[10, 24, 38, 50, 62, 76, 90].map((x, i) => <circle key={x} cx={x} cy={3 + 15 * (1 - ((x - 50) / 48) ** 2) * 0.85} r="3" fill={theme.sparkle[i % theme.sparkle.length]} />)}
  </svg>;
}

export function FestiveGreeting({ className = '' }: { className?: string }) {
  const theme = useFestive();
  if (!theme) return null;
  return <p className={`festive-greeting ${className}`}><span aria-hidden="true">{theme.emoji}</span>{theme.greeting}</p>;
}

/** Éclat de fête à l'endroit d'un élément (pointage réussi). Sans effet hors fête ou avec animations réduites. */
export function festiveBurst(target: Element | null) {
  const id = document.documentElement.dataset.festive;
  if (!id || !target || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = target.getBoundingClientRect(), colors = id === 'noel' ? ['#f4c542', '#12c6e0', '#ffffff', '#b9a6ff', '#ff8fb1'] : id === 'nouvel-an' ? ['#e9b824', '#f4d66b', '#5a3fd1', '#12c6e0', '#e2557a'] : ['#5a3fd1', '#12c6e0', '#f4d66b', '#e2557a'];
  const box = document.createElement('div'); box.className = 'festive-burst'; box.style.left = `${r.left + r.width / 2}px`; box.style.top = `${r.top + r.height / 2}px`;
  for (let i = 0; i < 26; i++) {
    const s = document.createElement('i'), a = (i / 26) * Math.PI * 2 + Math.random() * 0.4, d = 70 + Math.random() * 90;
    s.style.background = colors[i % colors.length]!; s.style.setProperty('--x', `${Math.cos(a) * d}px`); s.style.setProperty('--y', `${Math.sin(a) * d}px`); s.style.setProperty('--r', `${Math.random() * 540 - 270}deg`);
    box.appendChild(s);
  }
  document.body.appendChild(box); window.setTimeout(() => box.remove(), 1300);
  celebrate();
}
