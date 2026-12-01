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
        <h2 id={id} className="font-display text-lg leading-tight font-medium text-ink">
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-sm text-foreground-secondary">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

/** A quiet link at the end of a section heading ("All 4 →"); a full 44px tall target on touch screens (tap-row). */
export const cardLink =
  'tap-row inline-flex min-h-9 items-center gap-1 rounded-control px-2 -mx-2 text-sm font-medium text-accent-text hover:bg-accent-bg'

/**
 * Friendly empty state: a sketch, one sentence, and at most one action. The
 * title is a calm medium weight; the sketch is a little smaller on phones,
 * and smaller again on short ones, so the action stays on the first screen.
 */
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
      <Illustration name={illustration} className="w-24 phone-short:w-20 lg:w-28" />
      <p className="mt-2 font-display text-base font-medium text-ink">{title}</p>
      {children && <p className="mt-1 max-w-xs text-sm text-foreground-secondary">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
