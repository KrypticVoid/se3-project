import { useId } from 'react'

/**
 * ORORA's mark: an O drawn as a ring in the aurora's colours (mint, indigo, violet), holding a copper
 * ribbon that reads as both the northern lights and a line of spending. The ring keeps it in: private.
 * The app icons are drawn from the same geometry by scripts/build-icons.mjs; change both together.
 */
export function OroraMark({ className }: { className?: string }) {
  // One gradient per mark, so two on a page (masthead and footer) never share an id.
  const ring = `${useId()}-ring`
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={ring} x1="8" y1="40" x2="40" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'var(--color-brand-mint)' }} />
          <stop offset="0.5" style={{ stopColor: 'var(--color-brand-indigo)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-brand-violet)' }} />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="17" fill="none" stroke={`url(#${ring})`} strokeWidth="5.5" />
      <path
        d="M13.5 29c3.5 0 5-6 9-6s3.5 5 7.5 4c2.5-.6 3.5-5 4.5-7.5"
        fill="none"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-brand-copper"
      />
    </svg>
  )
}
