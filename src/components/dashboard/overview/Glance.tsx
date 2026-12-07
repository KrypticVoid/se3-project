import { useId, useState } from 'react'
import { PeriodPicker } from '~/components/app/PeriodPicker'
import { Icon } from '~/components/ui/Icon'
import { daysBetween } from '~/lib/dates'
import { formatCount, formatMoneyWhole, formatPercent } from '~/lib/money'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { Dashboard, Delta } from '~/lib/spending/insights'
import { ChangeSentence } from './ChangeSentence'
import type { PaneProps } from './pane-props'

/** "4% more", "2% less" or "About the same". */
function changeNote(delta: Delta) {
  if (delta.change === null) return null
  if (Math.abs(delta.change) < 0.005) return 'About the same'
  return `${formatPercent(Math.abs(delta.change))} ${delta.change > 0 ? 'more' : 'less'}`
}

/** One calm sentence for an empty period, instead of "R 0" and "100% less" under every figure. */
function quietSentence(d: Dashboard) {
  if (d.period === 'this-month') return 'Nothing spent this month yet.'
  if (d.period === 'last-month') return `Nothing spent in ${d.window.label}.`
  const label = PERIOD_OPTIONS.find((p) => p.id === d.period)?.label.toLowerCase() ?? d.window.label
  return `Nothing spent in the ${label}.`
}

/** The period's spend and how it compares; phones fold the other figures behind "More figures". */
export function Glance({ dashboard: d, className = '', compact = false }: PaneProps & { compact?: boolean }) {
  const [more, setMore] = useState(false)
  const statsId = useId()
  const t = d.totals
  const spent = t.spent.current
  const recurring = Math.min(d.series.recurring, spent)
  const quiet = d.transactions.length === 0
  // A daily average of a day or two just repeats the total.
  const showsPerDay = daysBetween(d.window.range.from, d.window.range.to) >= 3
  const stats = [
    { label: 'Money in', value: formatMoneyWhole(t.income.current), note: changeNote(t.income) },
    ...(showsPerDay ? [{ label: 'Per day', value: formatMoneyWhole(t.dailyAverage.current), note: changeNote(t.dailyAverage) }] : []),
    { label: 'Purchases', value: formatCount(t.purchases.current), note: changeNote(t.purchases) },
    { label: 'Recurring', value: formatMoneyWhole(recurring), note: spent > 0 ? `${formatPercent(recurring / spent)} of spending` : null },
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
            At a glance, {d.window.label}
          </h2>
          <PeriodPicker lead={quiet ? 'Showing' : 'Spent'} className="min-w-0" />
          {!quiet && (
            <button
              type="button"
              aria-expanded={more}
              aria-controls={statsId}
              onClick={() => setMore((open) => !open)}
              className="-mr-2 inline-flex min-h-9 shrink-0 items-center gap-1 rounded-control px-2 text-sm text-foreground-secondary hover:text-ink"
            >
              More figures
              <Icon name="chevron-down" className={`size-4 transition-transform ${more ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <h2 id="glance-title" className="pane-title">
            At a glance
          </h2>
          <p className="text-sm text-foreground-muted">{d.window.label}</p>
        </div>
      )}

      {quiet ? (
        <p className={`${compact ? 'mt-2' : 'mt-3 lg:short:mt-2'} font-display text-[1.375rem] leading-snug font-normal text-ink`}>
          {quietSentence(d)}
        </p>
      ) : (
        <div
          className={`${compact ? 'mt-1' : 'mt-3'} grid gap-y-5 lg:grid-cols-[minmax(0,auto)_1px_minmax(0,1fr)] lg:items-center lg:gap-x-10 lg:short:mt-2 xl:gap-x-14`}
        >
          <div className="min-w-0">
            <p className={`text-sm text-foreground-muted ${compact ? 'sr-only' : ''}`}>Spent</p>
            <p className="mt-1 font-display text-[2.75rem] leading-none font-normal tracking-tight text-ink sm:text-[3.25rem] lg:short:text-[2.5rem]">
              {formatMoneyWhole(spent)}
            </p>
            <ChangeSentence dashboard={d} />
          </div>
          <span aria-hidden="true" className="hidden h-20 w-px bg-border-light lg:block" />
          <dl id={statsId} hidden={compact && !more} className={`grid grid-cols-2 gap-x-6 gap-y-4 ${showsPerDay ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
            {stats.map((s) => (
              <div key={s.label} className="min-w-0">
                <dt className="text-sm text-foreground-muted">{s.label}</dt>
                <dd className="num mt-1 text-xl whitespace-nowrap text-ink">{s.value}</dd>
                {s.note && <dd className="mt-0.5 truncate text-xs text-foreground-muted">{s.note}</dd>}
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  )
}
