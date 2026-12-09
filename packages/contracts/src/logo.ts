// Logo KiT Hub redessiné en SVG (marque : arc, KiT, badge Hub), partagé par le web et l'app (react-native-svg :
// pas de nouvel APK). Coordonnées dans le repère du logo d'origine (kithub.png, 580 × 465). Généré à partir de mesures.

export type LogoPt = readonly [number, number];
/** Cadre de la marque seule, et du logo complet (marque + signature) : [x, y, largeur, hauteur]. */
export const LOGO_MARK_BOX = [14, 62, 524, 236] as const;
export const LOGO_FULL_BOX = [14, 62, 524, 318] as const;

export const LOGO_PATHS = {
  arc: 'M31.9 235.2C21.5 215.5 16.5 196.3 16.2 176C15.4 113.6 65.7 80.1 120 70C207.9 53.6 295.8 79.7 378 126.6C297.2 92.8 234 71 150 78C74.2 84.3 44.9 118.3 33.2 140C15.8 172.5 22.5 200 31.9 235.2Z',
  k: 'M52 155.5H71.7Q69.6 224.5 71.6 293.5H52Q53.9 224.5 52 155.5ZM71 223L134.4 155.5H152L88 218.3L154.4 293.5H131L71 224.6Z',
  i: 'M176.8 199.6Q185.7 198.4 194.6 199.6Q193.1 246 194.6 293.5H176.9Q178.3 246 176.8 199.6Z',
  t: 'M218.4 155.2H322.1V167.6Q320 165.8 314 165.9H280.6Q278.4 166 278.5 172Q278.3 236 280.1 293.5H260.2Q262 236 261.8 172Q261.9 166 259.7 165.9H226.4Q220.5 165.8 218.4 167.6Z',
  badge: 'M327 209.8H477.6C497.1 236.8 511.4 255.7 517.4 294H324.5Q310.3 294 310.3 279.6V226.6Q310.3 209.8 327 209.8Z',
  flag: 'M497.6 209.8H521.4Q536.2 209.8 536.2 224.6V256.2Q517 230 497.6 209.8Z',
  hub: 'M345.3 222.8H351.8V247.3H387.3V222.8H394V279.8H387.3V250.8H351.8V279.8H345.3ZM409 240.9H415.3V266.5Q415.3 277.2 425.5 277.2Q436 277.2 436 266V241H442.2V280H436.3V273.2Q433 280.8 424.8 280.8Q409 280.8 409 266.5ZM455 217.8H461.2V246.6Q466.5 240.4 474.6 240.4Q492 240.4 492 260.3Q492 280.4 474 280.4Q467 280.4 461.6 276.1L460.4 278.5H455ZM461.2 252.6V270.5Q466.3 276.8 474 276.8Q485.6 276.8 485.6 260.3Q485.6 244.1 474.4 244.1Q466.2 244.1 461.2 252.6Z',
};
export const LOGO_I_DOT = { cx: 185.75, cy: 162.6, r: 10.2 };
export const LOGO_COLORS = { arc: '#0bdcf7', ink: '#111111', flag: '#06defb', badge: [['0', '#6c44f0'], ['0.45', '#4a7ef3'], ['1', '#0dd3fb']] as [string, string][] };
/** Dégradé du badge (unités du repère). */
export const LOGO_BADGE_GRADIENT = { x1: 318, y1: 292, x2: 480, y2: 206 };
/** Signature sous la marque (logo complet) : texte centré, largeur imposée pour rester fidèle quelle que soit la police. */
export const LOGO_TAGLINE = [
  { text: 'Knowledge and Impact Trade', x: 290, y: 326, size: 13.5, width: 188, weight: '600' },
  { text: 'DIGITAL INNOVATION HUB', x: 289.5, y: 351, size: 21.5, width: 245, weight: '700' },
  { text: 'Innovation and Social Impact', x: 289.5, y: 371, size: 13, width: 189, weight: '500' },
] as const;

/* Repères pour les décors de fête (même repère) */
/** Ligne médiane de l'arc cyan, du bas gauche vers la pointe droite (11 points réguliers). */
export const LOGO_ARC: LogoPt[] = [[25.3, 216.3], [19.7, 174.2], [31, 133.6], [59.4, 102.3], [97, 82.9], [138.3, 73.7], [180.7, 71.8], [223.2, 75], [264.9, 83.2], [305.4, 95.4], [344.5, 111.1]];
/** Point du « i » de KiT. */
export const LOGO_I_DOT_PT: LogoPt = [185.75, 162.6];
/** Au-delà de la pointe de l'arc, au-dessus de « Hub » (croissant de l'Aïd). */
export const LOGO_ARC_END: LogoPt = [412, 112];
