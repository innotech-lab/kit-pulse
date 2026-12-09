// Thèmes de fête : couleurs, décor du logo, scène des cartes, particules et message, partagés par le web et l'app.
// Chaque fête a son propre univers (pas de thème générique). Actifs automatiquement selon le jour à Bujumbura ;
// l'admin peut les couper ou en forcer un (aperçu).

export const FESTIVE_IDS = ['noel', 'nouvel-an', 'travail', 'assomption', 'toussaint', 'aid-fitr', 'aid-adha'] as const;
export type FestiveId = typeof FESTIVE_IDS[number];
export type FestiveMode = 'auto' | 'off' | FestiveId;
export const FESTIVE_MODES: FestiveMode[] = ['auto', 'off', ...FESTIVE_IDS];

export interface FestiveColors {
  /** Boutons, onglet actif, liens */
  accent: string; accentInk: string; accentSoft: string;
  /** Second ton (décor, repères) */
  accent2: string; accent2Soft: string;
  /** Fond des écrans */
  bg: string;
  /** Dégradé des cartes mises en avant et du bandeau (haut → bas) */
  hero: [string, string];
}
export interface Festive {
  id: FestiveId; name: string; greeting: string;
  /** Ce qui tombe (ou monte, pour les lueurs) sur l'écran */
  particles: 'snow' | 'confetti' | 'petals' | 'embers' | 'blocks' | 'stars';
  /** Décor du logo */
  logo: 'bulbs' | 'sparklers' | 'stars12' | 'flame' | 'crescent' | 'gear';
  /** Scène des cartes mises en avant (pointage) et du bandeau du web */
  scene: 'night-snow' | 'fireworks' | 'gears' | 'rays' | 'candles' | 'lanterns' | 'arabesque';
  /** Décor suspendu en haut de l'écran */
  garland: 'bulbs' | 'streamers' | 'lanterns' | 'none';
  /** Reflet qui passe sur les boutons (coupé pour les fêtes sobres) */
  shine: boolean;
  colors: FestiveColors;
  /** Couleurs des particules et des lumières */
  sparkle: string[];
}

type Base = Omit<Festive, 'id' | 'greeting'>;
const THEMES: Record<FestiveId, Base> = {
  noel: {
    // Noël KiT Hub : nuit violette étoilée, or et cyan de la marque.
    name: 'Noël', particles: 'snow', logo: 'bulbs', scene: 'night-snow', garland: 'bulbs', shine: true,
    colors: { accent: '#4b2fc0', accentInk: '#3a2399', accentSoft: '#ece8fb', accent2: '#d9a521', accent2Soft: '#fbf3dc', bg: '#f2f0f8', hero: ['#2b1b72', '#0f0a33'] },
    sparkle: ['#f4c542', '#12c6e0', '#ffffff', '#ff8fb1', '#b9a6ff'],
  },
  'nouvel-an': {
    // Minuit : bleu nuit, or champagne, feux d'artifice.
    name: 'Jour de l’an', particles: 'confetti', logo: 'sparklers', scene: 'fireworks', garland: 'streamers', shine: true,
    colors: { accent: '#1d2a6b', accentInk: '#16205a', accentSoft: '#e7eaf7', accent2: '#c9a227', accent2Soft: '#faf3d9', bg: '#f3f3f8', hero: ['#141d52', '#060a24'] },
    sparkle: ['#e8c35a', '#f6e7b0', '#d9dde8', '#ffffff', '#c9a227'],
  },
  travail: {
    // Bleu de travail et ambre, engrenages.
    name: 'Fête du Travail', particles: 'blocks', logo: 'gear', scene: 'gears', garland: 'none', shine: true,
    colors: { accent: '#1f4e8c', accentInk: '#173c6c', accentSoft: '#e6eef8', accent2: '#e8891c', accent2Soft: '#fdf0df', bg: '#f3f5f8', hero: ['#1f4e8c', '#0e2a50'] },
    sparkle: ['#e8891c', '#f4b860', '#ffffff', '#8fb3e3'],
  },
  assomption: {
    // Bleu marial, blanc et or : lumière, nuages, douze étoiles.
    name: 'Assomption', particles: 'petals', logo: 'stars12', scene: 'rays', garland: 'none', shine: true,
    colors: { accent: '#2f6db5', accentInk: '#24548c', accentSoft: '#e7f0fa', accent2: '#c9a227', accent2Soft: '#faf3d9', bg: '#f4f7fb', hero: ['#3a7cc4', '#1b3f73'] },
    sparkle: ['#ffffff', '#f6e7b0', '#dbe8f7', '#f3d6e0'],
  },
  toussaint: {
    // Sobre : aubergine et lueur de bougie. Pas de reflet, pas de confettis.
    name: 'Toussaint', particles: 'embers', logo: 'flame', scene: 'candles', garland: 'none', shine: false,
    colors: { accent: '#5b3a5e', accentInk: '#472c4a', accentSoft: '#f1eaf1', accent2: '#e0a040', accent2Soft: '#fbf1dd', bg: '#f5f3f4', hero: ['#3b2340', '#1a0f1d'] },
    sparkle: ['#ffcf73', '#ffb347', '#fff1c9'],
  },
  'aid-fitr': {
    // Émeraude et or : lanternes, croissant et étoile.
    name: 'Aïd el-Fitr', particles: 'stars', logo: 'crescent', scene: 'lanterns', garland: 'lanterns', shine: true,
    colors: { accent: '#0f6b4f', accentInk: '#0b533d', accentSoft: '#e3f3ec', accent2: '#d4a537', accent2Soft: '#faf2db', bg: '#f3f6f4', hero: ['#0f6b4f', '#063527'] },
    sparkle: ['#f2cf6b', '#ffffff', '#d4a537', '#bfe8d6'],
  },
  'aid-adha': {
    // Bleu canard et cuivre : motif d'étoiles à huit branches, croissant.
    name: 'Aïd el-Adha', particles: 'stars', logo: 'crescent', scene: 'arabesque', garland: 'none', shine: true,
    colors: { accent: '#155e75', accentInk: '#104a5c', accentSoft: '#e3f1f5', accent2: '#c8873a', accent2Soft: '#f9eedf', bg: '#f3f6f7', hero: ['#164e63', '#082530'] },
    sparkle: ['#e9b45c', '#ffffff', '#c8873a', '#a5d8e6'],
  },
};

const GREETING: Record<FestiveId, (year: number) => string> = {
  noel: () => 'Joyeux Noël, l’équipe KiT Hub !',
  'nouvel-an': (y) => `Bonne année ${y} !`,
  travail: () => 'Bonne fête du Travail ! Merci pour tout ce que vous faites.',
  assomption: () => 'Bonne fête de l’Assomption',
  toussaint: () => 'Toussaint : une pensée pour ceux qui nous sont chers',
  'aid-fitr': () => 'Aïd Moubarak ! Bonne fête de l’Aïd el-Fitr',
  'aid-adha': () => 'Aïd Moubarak ! Bonne fête de l’Aïd el-Adha',
};

/** Thème d'une fête. `day` (AAAA-MM-JJ) sert à l'année du Jour de l'an (fin décembre : l'année qui arrive). */
export function festiveTheme(id: FestiveId, day = new Date().toISOString().slice(0, 10)): Festive {
  const y = Number(day.slice(0, 4)), year = id === 'nouvel-an' && day.slice(5, 7) === '12' ? y + 1 : y;
  return { ...THEMES[id], id, greeting: GREETING[id](year) };
}

/* ---------- Dates des deux Aïd (calendrier hégirien Umm al-Qura, calculé par le serveur) ---------- */
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
let hijri: Intl.DateTimeFormat | null | undefined;
function hijriMonthDay(day: string): [number, number] | null {
  if (hijri === undefined) { try { hijri = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { month: 'numeric', day: 'numeric', timeZone: 'UTC' }); } catch { hijri = null; } }
  if (!hijri) return null;
  const parts = hijri.formatToParts(new Date(`${day}T12:00:00Z`));
  const m = Number(parts.find((p) => p.type === 'month')?.value), d = Number(parts.find((p) => p.type === 'day')?.value);
  return Number.isFinite(m) && Number.isFinite(d) ? [m, d] : null;
}
const ADHA = /adha|tabaski|sacrifice/i, FITR = /fitr|ramadan|ramadhan/i, AID = /a[iï]d|eid/i;
/** Aïd dont `day` tombe dans la fenêtre (veille → surlendemain). Un jour férié enregistré prime sur le calcul (la lune peut décaler d'un jour). */
function aidFor(day: string, holidays: { date: string; label: string }[]): FestiveId | null {
  for (const h of holidays) {
    const id: FestiveId | null = ADHA.test(h.label) ? 'aid-adha' : FITR.test(h.label) || AID.test(h.label) ? 'aid-fitr' : null;
    if (id && day >= addDays(h.date, -1) && day <= addDays(h.date, 2)) return id;
  }
  for (const off of [-1, 0, 1, 2]) {
    const md = hijriMonthDay(addDays(day, -off));
    if (!md) return null;
    if (md[0] === 10 && md[1] === 1) return 'aid-fitr';
    if (md[0] === 12 && md[1] === 10) return 'aid-adha';
  }
  return null;
}

/** Fête du jour (jour local AAAA-MM-JJ, heure de Bujumbura), ou null. `holidays` : jours fériés enregistrés (pour les Aïd). */
export function festiveFor(day: string, holidays: { date: string; label: string }[] = []): Festive | null {
  const md = day.slice(5);
  if (md >= '12-20' && md <= '12-26') return festiveTheme('noel', day);
  if (md >= '12-30' || md <= '01-02') return festiveTheme('nouvel-an', day);
  if (md === '04-30' || md === '05-01') return festiveTheme('travail', day);
  if (md === '08-14' || md === '08-15') return festiveTheme('assomption', day);
  if (md >= '10-31' && md <= '11-02') return festiveTheme('toussaint', day);
  const aid = aidFor(day, holidays);
  return aid ? festiveTheme(aid, day) : null;
}
