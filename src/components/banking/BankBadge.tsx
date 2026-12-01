/** Bank initials on a neutral tile: no logos, so no one's branding is borrowed. */
export function BankBadge({ initials, className = 'size-10 text-sm' }: { initials: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-control border border-border-light bg-surface font-display font-bold text-ink ${className}`}
    >
      {initials}
    </span>
  )
}
