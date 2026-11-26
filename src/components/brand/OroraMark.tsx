/**
 * The ORORA Bank mark: two interlocking pill links, copper over indigo.
 * Sized by its container (use em-based height next to the wordmark).
 * Keep public/favicon.svg in sync if the geometry changes.
 */
export function OroraMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 57 47" className={className} aria-hidden="true" focusable="false">
      <rect
        x="26.5"
        y="1.5"
        width="19"
        height="39"
        rx="9.5"
        transform="rotate(45 36 21)"
        fill="none"
        strokeWidth="7"
        className="stroke-brand-copper"
      />
      <rect
        x="4.5"
        y="23.5"
        width="39"
        height="19"
        rx="9.5"
        fill="none"
        strokeWidth="7"
        className="stroke-brand-indigo"
      />
    </svg>
  )
}
