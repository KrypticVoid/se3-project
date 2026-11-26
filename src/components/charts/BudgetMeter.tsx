import { Icon } from '~/components/ui/Icon'
import { formatMoneyWhole } from '~/lib/money'
import type { BudgetRow } from '~/lib/spending/insights'

const FILL = { ok: 'bg-chart-bar', near: 'bg-warning', over: 'bg-danger' } as const

/**
 * Spend against a monthly limit. The fill carries the state (on track, could
 * go over, over), the tick marks the month-end projection, and the status line
 * says it in words with an icon.
 */
export function BudgetBar({ row }: { row: BudgetRow }) {
  const filled = Math.min(row.ratio, 1) * 100
  const projected = Math.min(row.projected / row.limit, 1) * 100
  const showProjection = row.status !== 'over' && row.projected > row.spent && projected - filled > 2

  return (
    <div
      className="relative h-2.5 w-full rounded-full bg-chart-track"
      role="meter"
      aria-valuemin={0}
      aria-valuemax={row.limit}
      aria-valuenow={Math.min(row.spent, row.limit)}
      aria-valuetext={`${formatMoneyWhole(row.spent)} of ${formatMoneyWhole(row.limit)}`}
    >
      <div className={`h-full rounded-full ${FILL[row.status]}`} style={{ width: `${filled}%` }} />
      {showProjection && (
        <span
          aria-hidden="true"
          className="absolute -top-1 h-4.5 w-0.5 rounded-full bg-foreground-muted"
          style={{ left: `calc(${projected}% - 1px)` }}
          title={`Projected ${formatMoneyWhole(row.projected)}`}
        />
      )}
    </div>
  )
}

export function BudgetStatusText({ row }: { row: BudgetRow }) {
  if (row.status === 'over') {
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-danger-text">
        <Icon name="alert" className="size-3.5" />
        {formatMoneyWhole(row.spent - row.limit)} over
      </span>
    )
  }
  if (row.status === 'near') {
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-warning-text">
        <Icon name="alert" className="size-3.5" />
        {row.projected > row.limit ? `Heading for ${formatMoneyWhole(row.projected)}` : `${formatMoneyWhole(row.remaining)} left`}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 font-semibold text-success-text">
      <Icon name="check" className="size-3.5" />
      {formatMoneyWhole(row.remaining)} left
    </span>
  )
}
