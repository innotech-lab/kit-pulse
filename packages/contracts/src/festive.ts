// Thèmes de fête : couleurs, décor du logo, particules (neige, confettis, étoiles) et message, partagés par le web et l'app.
// Actifs autour de la fête (Noël, Nouvel An) ou le jour même d'un jour férié enregistré. L'admin peut les couper ou en forcer un.

export type FestiveId = 'noel' | 'nouvel-an' | 'fete';
export type FestiveMode = 'auto' | 'off' | FestiveId;
export const FESTIVE_MODES: FestiveMode[] = ['auto', 'off', 'noel', 'nouvel-an', 'fete'];

export interface FestiveColors {
  /** Boutons, onglet actif, liens */
  accent: string; accentInk: string; accentSoft: string;
  /** Second ton (décor, repères) */
  accent2: string; accent2Soft: string;
  /** Fond des écrans */
  bg: string;
  /** Dégradé des cartes mises en avant */
  hero: [string, string];
}
export interface Festive {
  id: FestiveId; name: string; greeting: string; emoji: string;
  particles: 'snow' | 'confetti' | 'stars';
  /** Décor du logo : ampoules sur l'arc (Noël), étincelles (Nouvel An), guirlande (autres fêtes) */
  logo: 'bulbs' | 'sparkles' | 'garland';
  colors: FestiveColors;
  /** Couleurs des particules */
  sparkle: string[];
}

const THEMES: Record<FestiveId, Omit<Festive, 'name' | 'greeting'>> = {
  noel: {
    // Noël KiT Hub : nuit violette étoilée, or et cyan de la marque (pas de vert sapin ni de rouge).
    id: 'noel', emoji: '✨', particles: 'snow', logo: 'bulbs',
    colors: { accent: '#4b2fc0', accentInk: '#3a2399', accentSoft: '#ece8fb', accent2: '#d9a521', accent2Soft: '#fbf3dc', bg: '#f2f0f8', hero: ['#2b1b72', '#0f0a33'] },
    sparkle: ['#f4c542', '#12c6e0', '#ffffff', '#ff8fb1', '#b9a6ff'],
  },
  'nouvel-an': {
    id: 'nouvel-an', emoji: '🎆', particles: 'confetti', logo: 'sparkles',
    colors: { accent: '#25307a', accentInk: '#1c2560', accentSoft: '#e8eaf8', accent2: '#c99a17', accent2Soft: '#fbf3db', bg: '#f4f4f8', hero: ['#25307a', '#121845'] },
    sparkle: ['#e9b824', '#f4d66b', '#5a3fd1', '#12c6e0', '#ffffff', '#e2557a'],
  },
  fete: {
    id: 'fete', emoji: '🎉', particles: 'stars', logo: 'garland',
    colors: { accent: '#5a3fd1', accentInk: '#4a32b0', accentSoft: '#eeebfb', accent2: '#12c6e0', accent2Soft: '#e3f8fb', bg: '#f3f3f7', hero: ['#5a3fd1', '#3b2797'] },
    sparkle: ['#5a3fd1', '#12c6e0', '#f4d66b', '#e2557a'],
  },
};

/** Thème d'une fête précise (aperçu forcé par l'admin). */
export function festiveTheme(id: FestiveId, holidayName?: string): Festive {
  if (id === 'noel') return { ...THEMES.noel, name: 'Noël', greeting: 'Joyeux Noël, l’équipe KiT Hub !' };
  if (id === 'nouvel-an') return { ...THEMES['nouvel-an'], name: 'Nouvel An', greeting: 'Bonne et heureuse année !' };
  return { ...THEMES.fete, name: holidayName ?? 'Jour de fête', greeting: holidayName ? `Bonne fête : ${holidayName}` : 'Bonne fête à toutes et à tous' };
}

/**
 * Fête du jour (jour local AAAA-MM-JJ, heure de Bujumbura) : Noël du 20 au 26 décembre, Nouvel An du 30 décembre au 2 janvier,
 * sinon le jour férié enregistré ce jour-là. null hors fête.
 */
export function festiveFor(day: string, holidays: { date: string; label: string }[] = []): Festive | null {
  const md = day.slice(5);
  if (md >= '12-20' && md <= '12-26') return festiveTheme('noel');
  if (md >= '12-30' || md <= '01-02') return festiveTheme('nouvel-an');
  const h = holidays.find((x) => x.date === day);
  return h ? festiveTheme('fete', h.label) : null;
}
