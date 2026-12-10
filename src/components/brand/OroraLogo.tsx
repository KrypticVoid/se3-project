import { useId } from 'react'
import * as messages from '~/paraglide/messages.js'
import { CURVE, CURVE_DOT, LOGO_BOX, MARK_TRANSFORM, RAYS, SPARKS, WORDMARK } from './logo-shapes'

/** The ORORA logo: rays rising into a curve beside the wordmark, in greys that follow the theme. */
export function OroraLogo({ className }: { className?: string }) {
  // One gradient per logo, so two on a page (masthead and footer) never share an id.
  const ray = `${useId()}-ray`
  return (
    <svg viewBox={LOGO_BOX} className={className} role="img" aria-label={messages.brand_logo_label()} focusable="false">
      <defs>
        <linearGradient id={ray} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--color-logo-ray)' }} />
          <stop offset="0.4" stopOpacity="0.9" style={{ stopColor: 'var(--color-logo-ray-mid)' }} />
          <stop offset="0.7" stopOpacity="0.4" style={{ stopColor: 'var(--color-logo-ray-tip)' }} />
          <stop offset="1" stopOpacity="0" style={{ stopColor: 'var(--color-logo-ray-tip)' }} />
        </linearGradient>
      </defs>
      <g transform={MARK_TRANSFORM}>
        {RAYS.map(([x, y, height]) => (
          <rect key={x} x={x} y={y} width="12" height={height} rx="6" fill={`url(#${ray})`} />
        ))}
        <path d={CURVE} fill="none" strokeWidth="9" strokeLinecap="round" className="stroke-logo-line" />
        <circle {...CURVE_DOT} className="fill-logo-line" />
        {SPARKS.map((sparkPath) => (
          <path key={sparkPath} d={sparkPath} className="fill-logo-spark" />
        ))}
      </g>
      <path d={WORDMARK} className="fill-logo-word" />
    </svg>
  )
}
