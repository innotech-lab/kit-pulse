// Thème de fête (web) : le serveur dit quelle fête est active ; chaque fête a ses couleurs, son décor de logo,
// sa scène (bandeau du haut et carte de pointage), ses particules et son message. Rien en dehors des fêtes.
import { createContext, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  along, CRESCENT_PATH, FLAKE_PATH, FLAME_CORE_PATH, FLAME_PATH, GEAR_PATH, LANTERN_BODY_PATH, LANTERN_CAP_PATH, LANTERN_FOOT_PATH, LANTERN_WINDOWS_PATH,
  LOGO_ARC, LOGO_ARC_END, LOGO_FULL_BOX, LOGO_I_DOT_PT, LOGO_MARK_BOX, PETAL_PATH, SPARKLE_PATH, STAR5_PATH, STAR8_PATH, type Festive, type Pt,
} from '@kit-pulse/contracts';
import { api } from '../core/api.ts';
import './festive.css';

const FestiveContext = createContext<Festive | null>(null);
export const useFestive = () => useContext(FestiveContext);
/** Recharge le thème (après un changement dans l'admin). */
export const refreshFestive = () => dispatchEvent(new Event('kitpulse:festive'));
let current: Festive | null = null;

const VARS = ['--accent', '--accent-hover', '--accent-ink', '--accent-soft', '--accent-2', '--now', '--bg', '--festive-hero-a', '--festive-hero-b', '--festive-2-soft'];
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
    current = theme;
    const root = document.documentElement;
    if (!theme) { delete root.dataset.festive; delete root.dataset.festiveShine; VARS.forEach((v) => root.style.removeProperty(v)); return; }
    const c = theme.colors;
    root.dataset.festive = theme.id;
    if (theme.shine) root.dataset.festiveShine = ''; else delete root.dataset.festiveShine;
    [c.accent, c.accentInk, c.accentInk, c.accentSoft, c.accent2, c.accent2, c.bg, c.hero[0], c.hero[1], c.accent2Soft].forEach((v, i) => root.style.setProperty(VARS[i]!, v));
  }, [theme]);
  return <FestiveContext.Provider value={theme}>{children}<FestiveSky theme={theme} /></FestiveContext.Provider>;
}

// Suite pseudo-aléatoire stable : les décors ne sautent pas d'un rendu à l'autre.
const rand = (i: number, salt = 1) => { const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453; return x - Math.floor(x); };
const css = (o: Record<string, string | number>) => o as CSSProperties;
const pick = (t: Festive, i: number) => t.sparkle[i % t.sparkle.length]!;

/* ---------- Petites formes ---------- */
const Flake = () => <svg viewBox="0 0 24 24"><path d={FLAKE_PATH} stroke="rgba(120,140,190,0.55)" strokeWidth="2.6" strokeLinecap="round" fill="none" /><path d={FLAKE_PATH} stroke="#fff" strokeWidth="1.3" strokeLinecap="round" fill="none" /><circle cx="12" cy="12" r="1.6" fill="#fff" /></svg>;
const Shape = ({ d, fill, stroke }: { d: string; fill: string; stroke?: string }) => <svg viewBox="0 0 24 24"><path d={d} fill={fill} stroke={stroke} strokeWidth={stroke ? 1 : 0} /></svg>;
function Gear({ fill = 'none', stroke = 'currentColor' }: { fill?: string; stroke?: string }) { return <svg viewBox="0 0 24 24"><path d={GEAR_PATH} fill={fill} fillRule="evenodd" stroke={stroke} strokeWidth="0.7" /></svg>; }
function Lantern({ color, glow }: { color: string; glow: string }) {
  return <svg viewBox="0 0 24 36"><path d={LANTERN_CAP_PATH} fill={color} /><path d={LANTERN_BODY_PATH} fill={color} /><path d={LANTERN_WINDOWS_PATH} fill={glow} /><path d={LANTERN_FOOT_PATH} fill={color} /><circle cx="12" cy="35" r="1.2" fill={color} /></svg>;
}
function Flame() { return <svg viewBox="0 0 24 24"><path d={FLAME_PATH} fill="#ffb347" /><path d={FLAME_CORE_PATH} fill="#fff4cf" /></svg>; }
function Crescent({ color }: { color: string }) { return <svg viewBox="0 0 24 24"><path d={CRESCENT_PATH} fill={color} /><path d={STAR5_PATH} transform="translate(15.5 4) scale(0.32)" fill={color} /></svg>; }

/* ---------- Particules sur toute la page (CSS seul ; coupées si l'utilisateur réduit les animations) ---------- */
function FestiveSky({ theme }: { theme: Festive | null }) {
  const items = useMemo(() => Array.from({ length: 30 }, (_, i) => ({ i, left: rand(i) * 100, near: i % 6 === 1, soft: i % 3 === 0, size: rand(i, 2), duration: rand(i, 3), delay: -rand(i, 4) * 30, sway: 10 + rand(i, 5) * 34 })), []);
  if (!theme) return null;
  const k = theme.particles, n = k === 'embers' ? 18 : k === 'petals' || k === 'stars' ? 18 : 30;
  return <div className={`festive-sky is-${k}`} aria-hidden="true">{items.slice(0, n).map((p) => {
    const size = k === 'snow' ? (p.near ? 22 + p.size * 10 : p.soft ? 4 + p.size * 4 : 10 + p.size * 8) : k === 'petals' ? 12 + p.size * 10 : k === 'embers' ? 3 + p.size * 4 : k === 'stars' ? 8 + p.size * 8 : 6 + p.size * 6;
    const duration = (k === 'embers' ? 10 : k === 'petals' ? 14 : p.near ? 11 : 16) + p.duration * 14, color = pick(theme, p.i);
    const style = css({ left: `${p.left}%`, width: size, height: k === 'confetti' ? size * 1.7 : size, animationDuration: `${duration}s, ${duration / 3}s`, animationDelay: `${p.delay}s, ${p.delay}s`, '--sway': `${p.sway}px`, '--c': color });
    if (k === 'snow') return <span key={p.i} className={p.soft ? 'soft' : 'shape'} style={style}>{p.soft ? null : <Flake />}</span>;
    if (k === 'petals') return <span key={p.i} className="shape" style={style}><Shape d={PETAL_PATH} fill={color} stroke="rgba(160,170,200,0.45)" /></span>;
    if (k === 'stars') return <span key={p.i} className="shape twinkle" style={style}><Shape d={SPARKLE_PATH} fill={color} /></span>;
    if (k === 'blocks') return <span key={p.i} className={`block${p.i % 3 === 0 ? ' tri' : ''}`} style={style} />;
    if (k === 'embers') return <span key={p.i} className="ember" style={style} />;
    return <span key={p.i} className="confetti" style={style} />;
  })}</div>;
}

/* ---------- Décor du logo (dans un conteneur en position relative) ---------- */
const BULB_COLORS = ['#f4c542', '#12c6e0', '#ff8fb1', '#ffffff', '#b9a6ff'];
// Repère du logo SVG (KitHubLogo, complet ou marque seule) : positions en % de sa boîte.
const place = (box: readonly number[]) => ([x, y]: Pt) => ({ left: `${((x - box[0]!) / box[2]!) * 100}%`, top: `${((y - box[1]!) / box[3]!) * 100}%` });
/** Ampoules qui s'allument en vague, étoiles et étincelles qui flamboient lors d'une action réussie. */
export function celebrate() { document.querySelectorAll('.festive-wave').forEach((el) => { el.classList.remove('is-wave'); void (el as HTMLElement).offsetWidth; el.classList.add('is-wave'); }); }

export function LogoDecor({ full = true }: { full?: boolean }) {
  const theme = useFestive();
  if (!theme) return null;
  const at = place(full ? LOGO_FULL_BOX : LOGO_MARK_BOX);
  const c = theme.colors;
  switch (theme.logo) {
    case 'bulbs': return <span className="festive-wave logo-deco" aria-hidden="true">{LOGO_ARC.map((p, i) => <i key={i} className="bulb" style={css({ ...at(p), '--c': BULB_COLORS[i % BULB_COLORS.length]!, '--i': i, animationDelay: `${rand(i, 9) * 2}s` })} />)}</span>;
    case 'sparklers': return <span className="festive-wave logo-deco" aria-hidden="true">{LOGO_ARC.map((p, i) => <i key={i} className="spark" style={css({ ...at(p), '--i': i, animationDelay: `${rand(i, 9) * 1.6}s`, width: `${i % 3 ? 7 : 10}%` })}><Shape d={SPARKLE_PATH} fill={pick(theme, i)} /></i>)}</span>;
    case 'stars12': return <span className="festive-wave logo-deco" aria-hidden="true">{along(LOGO_ARC, 12).map((p, i) => <i key={i} className="star12" style={css({ ...at(p), '--i': i, animationDelay: `${i * 0.25}s` })}><Shape d={STAR5_PATH} fill={c.accent2} /></i>)}</span>;
    case 'flame': return <span className="festive-wave logo-deco" aria-hidden="true"><i className="flame" style={at(LOGO_I_DOT_PT)}><Flame /></i></span>;
    case 'crescent': return <span className="festive-wave logo-deco" aria-hidden="true"><i className="crescent" style={at(LOGO_ARC_END)}><Crescent color={c.accent2} /></i></span>;
    case 'gear': return <span className="festive-wave logo-deco" aria-hidden="true"><i className="gear" style={css({ ...at(LOGO_ARC[0]!), color: c.accent2 })}><Gear fill={c.accent2} stroke="none" /></i></span>;
  }
}

/* ---------- Décor suspendu en haut du bandeau ---------- */
function Garland({ theme }: { theme: Festive }) {
  if (theme.garland === 'bulbs') {
    const pts: [number, number][] = [];
    for (let s = 0; s < 6; s++) for (let j = 1; j < 5; j++) { const t = j / 5; pts.push([((s + t) / 6) * 100, 4 + 52 * t * (1 - t)]); }
    return <><svg className="garland-wire" viewBox="0 0 600 34" preserveAspectRatio="none" aria-hidden="true"><path d="M0 4 Q50 30 100 4 Q150 30 200 4 Q250 30 300 4 Q350 30 400 4 Q450 30 500 4 Q550 30 600 4" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" fill="none" vectorEffect="non-scaling-stroke" /></svg>
      <div className="festive-wave garland-bulbs" aria-hidden="true">{pts.map(([x, y], i) => <i key={i} className="bulb" style={css({ left: `${x}%`, top: `${y}px`, '--c': BULB_COLORS[i % BULB_COLORS.length]!, '--i': i, animationDelay: `${rand(i, 9) * 2}s` })} />)}</div></>;
  }
  if (theme.garland === 'streamers') return <svg className="streamers" viewBox="0 0 600 60" preserveAspectRatio="none" aria-hidden="true">
    {[0, 1, 2].map((r) => <path key={r} d={`M0 ${6 + r * 6} ${Array.from({ length: 12 }, (_, i) => `Q${i * 50 + 25} ${(i % 2 ? 26 : -2) + r * 6} ${i * 50 + 50} ${6 + r * 6}`).join(' ')}`} stroke={pick(theme, r)} strokeWidth={r === 1 ? 2.2 : 1.4} fill="none" opacity={0.85} vectorEffect="non-scaling-stroke" />)}
  </svg>;
  if (theme.garland === 'lanterns') return <div className="garland-lanterns" aria-hidden="true">
    <svg className="garland-wire" viewBox="0 0 600 34" preserveAspectRatio="none"><path d="M0 2 Q150 26 300 6 Q450 26 600 2" stroke="rgba(255,255,255,0.35)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke" /></svg>
    {[8, 22, 36, 64, 78, 92].map((x, i) => <span key={x} className="lantern" style={css({ left: `${x}%`, '--len': `${10 + (i % 3) * 9}px`, animationDelay: `${i * 0.4}s` })}><Lantern color={theme.colors.accent2} glow="#ffe8a3" /></span>)}
  </div>;
  return null;
}

/* ---------- Scène (bandeau du haut, fond sombre) ---------- */
function Stars({ n = 30, gold }: { n?: number; gold: string }) {
  const stars = useMemo(() => Array.from({ length: n }, (_, i) => ({ x: rand(i, 21) * 100, y: 8 + rand(i, 22) * 80, s: rand(i, 23) })), [n]);
  return <>{stars.map((s, i) => <span key={i} className={s.s > 0.82 ? 'star big' : 'star'} style={css({ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${s.s * 3}s`, '--gold': gold })} />)}</>;
}
function Firework({ x, y, delay, colors }: { x: number; y: number; delay: number; colors: string[] }) {
  return <span className="firework" style={css({ left: `${x}%`, top: `${y}%`, '--d': `${delay}s` })}>{Array.from({ length: 14 }, (_, i) => <i key={i} style={css({ '--a': `${(i / 14) * 360}deg`, '--c': colors[i % colors.length]! })} />)}</span>;
}
function SceneArt({ theme, where }: { theme: Festive; where: 'banner' | 'card' }) {
  const c = theme.colors, gold = c.accent2;
  switch (theme.scene) {
    case 'night-snow': return <><Stars gold="#f4c542" /><span className="moon" />{where === 'card' && <Baubles />}</>;
    case 'fireworks': return <><Stars n={22} gold={gold} /><Firework x={18} y={35} delay={0} colors={theme.sparkle} /><Firework x={56} y={22} delay={1.1} colors={theme.sparkle} /><Firework x={84} y={42} delay={2.2} colors={theme.sparkle} /></>;
    case 'gears': return <><span className="blueprint" /><span className="gear-a"><Gear stroke="rgba(255,255,255,0.35)" /></span><span className="gear-b"><Gear fill={gold} stroke="none" /></span><span className="gear-c"><Gear stroke="rgba(255,255,255,0.25)" /></span></>;
    case 'rays': return <><span className="rays" /><span className="halo" /><Stars n={12} gold={gold} /><svg className="clouds" viewBox="0 0 400 60" preserveAspectRatio="none"><ellipse cx="60" cy="52" rx="90" ry="20" /><ellipse cx="190" cy="58" rx="120" ry="22" /><ellipse cx="330" cy="50" rx="100" ry="20" /></svg></>;
    case 'candles': return <><span className="candle-glow" /><div className="candles">{[34, 52, 26, 44, 30].map((h, i) => <span key={i} className="candle" style={css({ '--h': `${h}px`, animationDelay: `${i * 0.3}s` })}><i className="wick"><Flame /></i></span>)}</div></>;
    case 'lanterns': return <><Stars n={20} gold={gold} /><span className="moon-crescent"><Crescent color="#fff3c4" /></span>{where === 'card' && <Garland theme={{ ...theme, garland: 'lanterns' }} />}</>;
    case 'arabesque': return <><span className="arabesque" style={css({ '--pat': `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='${STAR8_PATH}' fill='none' stroke='${gold}' stroke-width='0.6'/></svg>`)}")` })} /><Stars n={14} gold={gold} /><span className="moon-crescent"><Crescent color={gold} /></span></>;
  }
}
function Baubles() { return <>{[['70%', 26, '#d9a521'], ['78%', 44, '#12c6e0'], ['86%', 18, '#ff8fb1']].map(([left, len, color], i) => <span key={i} className="bauble" style={css({ left: left as string, '--len': `${len}px`, '--c': color as string, animationDelay: `${i * 0.35}s` })} />)}</>; }

/** Bandeau de fête en haut des pages : la scène de la fête, son décor suspendu et son message. */
export function FestiveBanner() {
  const theme = useFestive();
  if (!theme) return null;
  return <div className={`festive-banner scene-${theme.scene}`} role="note">
    <SceneArt theme={theme} where="banner" />
    <Garland theme={theme} />
    <p>{theme.greeting}</p>
    {theme.scene === 'night-snow' && <svg className="snowcap" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10 V4 Q4 7 8 4 Q12 1 16 5 Q20 8 24 4 Q28 1 33 4 Q38 8 42 4 Q46 1 50 4 Q54 7 58 4 Q62 1 67 4 Q72 8 76 4 Q80 0 84 4 Q88 7 92 4 Q96 1 100 4 V10 Z" fill="var(--bg)" /></svg>}
  </div>;
}

/** Décor de la carte de pointage (fond clair) : un rappel discret de la scène. */
export function HeroDecor() {
  const theme = useFestive();
  if (!theme) return null;
  const c = theme.colors;
  return <div className={`hero-decor scene-${theme.scene}`} aria-hidden="true">
    {theme.scene === 'night-snow' && <><svg className="snowcap-top" viewBox="0 0 100 10" preserveAspectRatio="none"><path d="M0 0 H100 V4 Q96 8 92 5 Q88 2 84 6 Q80 10 76 6 Q72 2 67 5 Q62 8 58 4 Q54 1 50 5 Q46 9 42 5 Q38 2 33 5 Q28 9 24 5 Q20 2 16 6 Q12 10 8 5 Q4 2 0 5 Z" fill="#fff" /></svg><Baubles /></>}
    {theme.scene === 'fireworks' && <><Firework x={74} y={30} delay={0} colors={theme.sparkle} /><Firework x={90} y={55} delay={1.4} colors={theme.sparkle} /></>}
    {theme.scene === 'gears' && <><span className="gear-a"><Gear stroke={c.accent} /></span><span className="gear-b"><Gear fill={c.accent2} stroke="none" /></span></>}
    {theme.scene === 'rays' && <span className="rays" />}
    {theme.scene === 'candles' && <div className="candles">{[30, 44, 24].map((h, i) => <span key={i} className="candle" style={css({ '--h': `${h}px`, animationDelay: `${i * 0.3}s` })}><i className="wick"><Flame /></i></span>)}</div>}
    {theme.scene === 'lanterns' && <Garland theme={theme} />}
    {theme.scene === 'arabesque' && <span className="arabesque" style={css({ '--pat': `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='${STAR8_PATH}' fill='none' stroke='${c.accent2}' stroke-width='0.7'/></svg>`)}")` })} />}
  </div>;
}

/** Message de fête (page de connexion). */
export function FestiveGreeting({ className = '' }: { className?: string }) {
  const theme = useFestive();
  if (!theme) return null;
  return <p className={`festive-greeting ${className}`}>{theme.greeting}</p>;
}

/** Éclat de fête à l'endroit d'un élément (pointage réussi). Sans effet hors fête ou avec animations réduites. */
export function festiveBurst(target: Element | null) {
  const theme = current;
  if (!theme || !target || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  celebrate();
  if (theme.id === 'toussaint') return; // fête sobre : pas d'éclat
  const r = target.getBoundingClientRect();
  const box = document.createElement('div'); box.className = 'festive-burst'; box.style.left = `${r.left + r.width / 2}px`; box.style.top = `${r.top + r.height / 2}px`;
  for (let i = 0; i < 26; i++) {
    const s = document.createElement('i'), a = (i / 26) * Math.PI * 2 + Math.random() * 0.4, d = 70 + Math.random() * 90;
    s.style.background = theme.sparkle[i % theme.sparkle.length]!; s.style.setProperty('--x', `${Math.cos(a) * d}px`); s.style.setProperty('--y', `${Math.sin(a) * d}px`); s.style.setProperty('--r', `${Math.random() * 540 - 270}deg`);
    box.appendChild(s);
  }
  document.body.appendChild(box); window.setTimeout(() => box.remove(), 1300);
}
