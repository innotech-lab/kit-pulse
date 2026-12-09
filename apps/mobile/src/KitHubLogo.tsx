// Logo KiT Hub en SVG (mêmes tracés que le web) : net à toutes les tailles, recolorable. react-native-svg est déjà
// dans l'APK : ce logo arrive par mise à jour OTA. L'icône de l'app, le splash et l'icône de notification restent des PNG.
import { useId } from 'react';
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop, Text } from 'react-native-svg';
import { LOGO_BADGE_GRADIENT, LOGO_COLORS, LOGO_FULL_BOX, LOGO_I_DOT, LOGO_MARK_BOX, LOGO_PATHS, LOGO_TAGLINE } from '@kit-pulse/contracts';

/** Rapport largeur / hauteur du logo (marque seule ou complet). */
export const logoRatio = (full: boolean) => { const b = full ? LOGO_FULL_BOX : LOGO_MARK_BOX; return b[2] / b[3]; };

export function KitHubLogo({ height, full = false, ink = LOGO_COLORS.ink }: { height: number; full?: boolean; ink?: string }) {
  const id = `khb${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [x, y, w, h] = full ? LOGO_FULL_BOX : LOGO_MARK_BOX, g = LOGO_BADGE_GRADIENT;
  return <Svg width={height * (w / h)} height={height} viewBox={`${x} ${y} ${w} ${h}`} accessibilityLabel="KiT Hub">
    <Defs><LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>{LOGO_COLORS.badge.map(([o, c]) => <Stop key={o} offset={o} stopColor={c} />)}</LinearGradient></Defs>
    <Path d={LOGO_PATHS.arc} fill={LOGO_COLORS.arc} />
    <G fill={ink}><Path d={LOGO_PATHS.k} /><Circle cx={LOGO_I_DOT.cx} cy={LOGO_I_DOT.cy} r={LOGO_I_DOT.r} /><Path d={LOGO_PATHS.i} /><Path d={LOGO_PATHS.t} /></G>
    <Path d={LOGO_PATHS.badge} fill={`url(#${id})`} />
    <Path d={LOGO_PATHS.flag} fill={LOGO_COLORS.flag} />
    <Path d={LOGO_PATHS.hub} fill="#ffffff" fillRule="evenodd" />
    {full && LOGO_TAGLINE.map((l) => <Text key={l.text} x={l.x} y={l.y} fill={ink} fontFamily="sans-serif" fontSize={l.size} fontWeight={l.weight} textAnchor="middle" textLength={l.width} lengthAdjust="spacingAndGlyphs">{l.text}</Text>)}
  </Svg>;
}
