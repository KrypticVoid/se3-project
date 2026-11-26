import type { ReactNode } from 'react'
import Illustration, { type IllustrationName } from '~/components/ui/Illustration'

/** Card heading with an optional subtitle and a trailing action (link or button). */
export function CardHeading({
  id,
  title,
  subtitle,
  action,
}: {
  id: string
  title: string
  subtitle?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="font-display text-lg leading-tight font-bold text-ink">
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-sm text-foreground-secondary">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

export const cardLink =
  'inline-flex min-h-9 items-center gap-1 rounded-control px-2 -mx-2 text-sm font-semibold text-accent-text hover:bg-accent-bg'

/** Friendly empty state: a sketch, one sentence, and at most one action. */
export function EmptyState({
  illustration,
  title,
  children,
  action,
}: {
  illustration: IllustrationName
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center px-4 py-6 text-center">
      <Illustration name={illustration} className="w-28" />
      <p className="mt-2 font-display text-base font-bold text-ink">{title}</p>
      {children && <p className="mt-1 max-w-xs text-sm text-foreground-secondary">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
