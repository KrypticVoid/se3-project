function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase()
}

/**
 * Initials badge for the signed-in user. Decorative: the name is always shown or labelled nearby.
 * `band` is the lime version for the ink band, where the indigo tint would disappear.
 */
export default function Avatar({
  name,
  className = 'size-9 text-sm',
  tone = 'default',
}: {
  name: string
  className?: string
  tone?: 'default' | 'band'
}) {
  const colours = tone === 'band' ? 'bg-highlight text-on-highlight' : 'bg-accent-bg-strong text-accent-text'
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-display font-bold ${colours} ${className}`}
    >
      {initials(name)}
    </span>
  )
}
