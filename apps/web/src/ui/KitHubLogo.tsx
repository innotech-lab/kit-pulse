// Logo KiT Hub en SVG (net à toutes les tailles) : marque seule ou logo complet avec la signature.
import { useId } from 'react';
import { LOGO_BADGE_GRADIENT, LOGO_COLORS, LOGO_FULL_BOX, LOGO_I_DOT, LOGO_MARK_BOX, LOGO_PATHS, LOGO_TAGLINE } from '@kit-pulse/contracts';

export function KitHubLogo({ full = true, ink = LOGO_COLORS.ink, className = 'kh-logo' }: { full?: boolean; ink?: string; className?: string }) {
  const id = `kh-badge-${useId().replace(/:/g, '')}`;
  const [x, y, w, h] = full ? LOGO_FULL_BOX : LOGO_MARK_BOX, g = LOGO_BADGE_GRADIENT;
  return <svg className={className} viewBox={`${x} ${y} ${w} ${h}`} width={w} height={h} role="img" aria-label="KiT Hub">
    <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>{LOGO_COLORS.badge.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}</linearGradient></defs>
    <path d={LOGO_PATHS.arc} fill={LOGO_COLORS.arc} />
    <g fill={ink}><path d={LOGO_PATHS.k} /><circle cx={LOGO_I_DOT.cx} cy={LOGO_I_DOT.cy} r={LOGO_I_DOT.r} /><path d={LOGO_PATHS.i} /><path d={LOGO_PATHS.t} /></g>
    <path d={LOGO_PATHS.badge} fill={`url(#${id})`} />
    <path d={LOGO_PATHS.flag} fill={LOGO_COLORS.flag} />
    <path d={LOGO_PATHS.hub} fill="#fff" fillRule="evenodd" />
    {full && <g fill={ink} textAnchor="middle" fontFamily="'Century Gothic', Futura, 'Avenir Next', Montserrat, 'Segoe UI', sans-serif">
      {LOGO_TAGLINE.map((l) => <text key={l.text} x={l.x} y={l.y} fontSize={l.size} fontWeight={l.weight} textLength={l.width} lengthAdjust="spacingAndGlyphs">{l.text}</text>)}
    </g>}
  </svg>;
}
