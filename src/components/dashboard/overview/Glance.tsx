import { useId, useState } from 'react'
import { PeriodPicker } from '~/components/app/PeriodPicker'
import { Icon } from '~/components/ui/Icon'
import { daysBetween } from '~/lib/dates'
import { formatCount, formatMoneyWhole, formatPercent } from '~/lib/money'
import type { Dashboard, Delta } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'
import { ChangeSentence } from './ChangeSentence'
import type { PaneProps } from './pane-props'

/** "4% more", "2% less" or "About the same". */
function changeNote(delta: Delta) {
  if (delta.change === null) return null
  if (Math.abs(delta.change) < 0.005) return messages.overview_glance_change_flat()
  const percent = formatPercent(Math.abs(delta.change))
  return delta.change > 0 ? messages.overview_glance_change_up({ percent }) : messages.overview_glance_change_down({ percent })
}

/** One calm sentence for an empty period, instead of "R 0" and "100% less" under every figure. */
function quietSentence(dashboard: Dashboard) {
  if (dashboard.period === 'this-month') return messages.overview_glance_quiet_this_month()
  if (dashboard.period === 'last-month') return messages.overview_glance_quiet_range({ range: dashboard.window.label })
  return messages.overview_glance_quiet_months({ count: Number(dashboard.period.slice(0, -1)) })
}

/** The period's spend and how it compares; phones fold the other figures behind "More figures". */
export function Glance({ dashboard, className = '', compact = false }: PaneProps & { compact?: boolean }) {
  const [more, setMore] = useState(false)
  const statsId = useId()
  const totals = dashboard.totals
  const spent = totals.spent.current
  const recurring = Math.min(dashboard.series.recurring, spent)
  const quiet = dashboard.transactions.length === 0
  // A daily average of a day or two just repeats the total.
  const showsPerDay = daysBetween(dashboard.window.range.from, dashboard.window.range.to) >= 3
  const stats = [
    { label: messages.overview_glance_stat_money_in(), value: formatMoneyWhole(totals.income.current), note: changeNote(totals.income) },
    ...(showsPerDay
      ? [{ label: messages.overview_glance_stat_per_day(), value: formatMoneyWhole(totals.dailyAverage.current), note: changeNote(totals.dailyAverage) }]
      : []),
    { label: messages.overview_glance_stat_purchases(), value: formatCount(totals.purchases.current), note: changeNote(totals.purchases) },
    {
      label: messages.overview_glance_stat_recurring(),
      value: formatMoneyWhole(recurring),
      note: spent > 0 ? messages.overview_glance_recurring_share({ percent: formatPercent(recurring / spent) }) : null,
    },
  ]

  return (
    <section
      aria-labelledby="glance-title"
      className={`glass flex-col px-5 py-4 phone-short:py-3.5 sm:px-7 sm:py-5 lg:py-4 lg:short:py-3 ${className}`}
    >
      {compact ? (
        // "Spent [this month ▾]" reads on into the total below it.
        <div className="-mt-1.5 flex items-center justify-between gap-3">
          <h2 id="glance-title" className="sr-only">
            {messages.overview_glance_title_period({ range: dashboard.window.label })}
          </h2>
          {/* Quiet periods keep the picker's own lead. */}
          <PeriodPicker lead={quiet ? undefined : messages.overview_glance_lead_spent()} className="min-w-0" />
          {!quiet && (
            <button
              type="button"
              aria-expanded={more}
              aria-controls={statsId}
              onClick={() => setMore((open) => !open)}
              className="-mr-2 inline-flex min-h-9 shrink-0 items-center gap-1 rounded-control px-2 text-sm text-foreground-secondary hover:text-ink"
            >
              {messages.overview_glance_more_figures()}
              <Icon name="chevron-down" className={`size-4 transition-transform ${more ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <h2 id="glance-title" className="pane-title">
            {messages.overview_glance_title()}
          </h2>
          <p className="text-sm text-foreground-muted">{dashboard.window.label}</p>
        </div>
      )}

      {quiet ? (
        <p className={`${compact ? 'mt-2' : 'mt-3 lg:short:mt-2'} font-display text-[1.375rem] leading-snug font-normal text-ink`}>
          {quietSentence(dashboard)}
        </p>
      ) : (
        <div
          className={`${compact ? 'mt-1' : 'mt-3'} grid gap-y-5 lg:grid-cols-[minmax(0,auto)_1px_minmax(0,1fr)] lg:items-center lg:gap-x-10 lg:short:mt-2 xl:gap-x-14`}
        >
          <div className="min-w-0">
            <p className={`text-sm text-foreground-muted ${compact ? 'sr-only' : ''}`}>{messages.overview_glance_spent_label()}</p>
            <p className="mt-1 font-display text-[2.75rem] leading-none font-normal tracking-tight text-ink sm:text-[3.25rem] lg:short:text-[2.5rem]">
              {formatMoneyWhole(spent)}
            </p>
            <ChangeSentence dashboard={dashboard} />
          </div>
          <span aria-hidden="true" className="hidden h-20 w-px bg-border-light lg:block" />
          <dl id={statsId} hidden={compact && !more} className={`grid grid-cols-2 gap-x-6 gap-y-4 ${showsPerDay ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
            {stats.map((stat) => (
              <div key={stat.label} className="min-w-0">
                <dt className="text-sm text-foreground-muted">{stat.label}</dt>
                <dd className="num mt-1 text-xl whitespace-nowrap text-ink">{stat.value}</dd>
                {stat.note && <dd className="mt-0.5 truncate text-xs text-foreground-muted">{stat.note}</dd>}
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  )
}
