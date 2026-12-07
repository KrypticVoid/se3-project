function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase()
}

/** Decorative initials, drawn by CSS so an avatar button has no visible text its name leaves out (WCAG 2.5.3). */
export function Avatar({ name, className = 'size-9 text-sm' }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-initials={initials(name)}
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-accent-bg-strong font-display font-bold text-accent-text before:content-[attr(data-initials)] ${className}`}
    />
  )
}
