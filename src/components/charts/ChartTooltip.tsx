import type { CSSProperties, ReactNode, Ref } from 'react'

/** The charts' one tooltip look; the chart places it, and it never takes the pointer. */
export function ChartTooltip({
  title,
  style,
  children,
  ref,
  hidden = false,
}: {
  title: ReactNode
  style: CSSProperties
  children: ReactNode
  ref?: Ref<HTMLDivElement>
  /** Out of the accessibility tree, when the chart announces the same words itself. */
  hidden?: boolean
}) {
  return (
    <div
      ref={ref}
      aria-hidden={hidden || undefined}
      className="pointer-events-none absolute z-10 w-max max-w-64 rounded-control border border-border-light bg-card px-3 py-2 shadow-[var(--shadow-pop)]"
      style={style}
    >
      <p className="text-xs text-foreground-secondary">{title}</p>
      {children}
    </div>
  )
}
