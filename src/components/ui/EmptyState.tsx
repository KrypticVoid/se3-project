import type { ReactNode } from 'react'
import { Illustration, type IllustrationName } from './Illustration'

/** A sketch, one sentence and at most one action, sized to keep the action on the first screen. */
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
