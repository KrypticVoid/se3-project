import { ParaglideMessage } from '@inlang/paraglide-js-react'
import type { ReactNode } from 'react'
import { formatPercent } from '~/lib/money'
import type { Dashboard } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'

/** "25% more than the same days last month": the words carry the meaning, the colour only echoes it. */
export function ChangeSentence({ dashboard }: { dashboard: Dashboard }) {
  const change = dashboard.totals.spent.change
  const className = 'mt-2 text-md text-foreground-secondary lg:short:mt-1.5'
  if (change === null) return <p className={className}>{messages.overview_change_none()}</p>
  const sameDays = dashboard.period === 'this-month'
  const range = dashboard.window.previousLabel
  if (Math.abs(change) < 0.005) {
    return <p className={className}>{sameDays ? messages.overview_change_flat_same_days() : messages.overview_change_flat_range({ range })}</p>
  }
  const up = change > 0
  const percent = formatPercent(Math.abs(change))
  const markup = {
    change: ({ children }: { children?: ReactNode }) => (
      <span className={`font-medium ${up ? 'text-danger-text' : 'text-success-text'}`}>{children}</span>
    ),
  }
  return (
    <p className={className}>
      {sameDays ? (
        <ParaglideMessage message={up ? messages.overview_change_up_same_days : messages.overview_change_down_same_days} inputs={{ percent }} markup={markup} />
      ) : (
        <ParaglideMessage message={up ? messages.overview_change_up_range : messages.overview_change_down_range} inputs={{ percent, range }} markup={markup} />
      )}
    </p>
  )
}
