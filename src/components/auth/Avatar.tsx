function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase()
}

/** Initials badge for the signed-in user. Decorative: the name is always shown or labelled nearby. */
export default function Avatar({ name, className = 'size-9 text-sm' }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-accent-bg-strong font-display font-bold text-accent-text ${className}`}
    >
      {initials(name)}
    </span>
  )
}
