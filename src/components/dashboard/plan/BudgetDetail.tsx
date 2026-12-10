import { Link } from '@tanstack/react-router'
import type { Ref } from 'react'
import { useAskOrora } from '~/hooks/useAskOrora'
import type { LegendItem } from '~/components/charts/PaceLegend'
import type { PaceColumn } from '~/components/charts/PaceTable'
import { Icon } from '~/components/ui/Icon'
import { formatMoney, formatMoneyWhole } from '~/lib/money'
import type { BudgetRow } from '~/lib/spending/insights'
import { budgetAmounts, budgetPeriod, budgetPlaces, budgetSeries, budgetWords } from '~/lib/spending/plan-words'
import { DetailHead } from './DetailHead'
import { DetailHero } from './DetailHero'
import { DetailLead } from './DetailLead'
import { FOOT_LINK } from './plan-classes'
import { PlanChart } from './PlanChart'
import { PlanChip } from './PlanChip'

/** What's left (or over), and spending so far against an even pace to the limit. */
export function BudgetDetail({
  row,
  compact,
  titleId,
  headingRef,
  onEdit,
}: {
  row: BudgetRow
  compact: boolean
  titleId: string
  headingRef?: Ref<HTMLHeadingElement>
  onEdit: () => void
}) {
  const { enabled, ask } = useAskOrora()
  const words = budgetWords(row)
  const series = budgetSeries(row)
  const monthly = row.budget.period.kind === 'monthly'
  const facts = [budgetPlaces(row), row.lastMonth !== null ? `${formatMoneyWhole(row.lastMonth)} last month` : null].filter(Boolean)
  // The sentence already says it for these: nothing spent, not started, or only regular payments.
  const amounts = row.phase === 'upcoming' || row.spent === 0 || words.word === 'Paid for the month' ? null : `${budgetAmounts(row)}.`
  const legend: LegendItem[] = [
    { key: 'spent', text: 'Spent', slot: 0 },
    ...(series.projection ? [{ key: 'projection', text: 'At this pace', slot: 0 as const, dashed: true }] : []),
    { key: 'even', text: 'Even pace', previous: true },
  ]
  const whole = (value: number | null | undefined) => (value === null || value === undefined ? '–' : formatMoneyWhole(value))
  const columns: PaceColumn[] = [
    { key: 'step', header: 'Spent', cell: (i) => (series.values[i] === null ? '–' : formatMoney(series.added[i] ?? 0)) },
    { key: 'so-far', header: 'So far', cell: (i) => whole(series.values[i]), strong: true },
    ...(series.projection ? [{ key: 'projection', header: 'At this pace', cell: (i: number) => whole(series.values[i] === null ? series.projection?.[i] : null) }] : []),
    { key: 'even', header: 'Even pace', cell: (i) => whole(series.even[i]), edge: true },
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DetailHead
        titleId={titleId}
        headingRef={headingRef}
        chip={<PlanChip chip={row.category ?? 'flag'} className="size-9" />}
        title={row.name}
        sub={budgetPeriod(row)}
        onEdit={onEdit}
        editLabel={`the ${row.name} budget`}
      />
      <DetailHero tone={words.tone === 'over' ? 'over' : 'ink'}>{words.hero}</DetailHero>
      <DetailLead>
        {amounts && <span className="num">{amounts} </span>}
        {words.line}
      </DetailLead>

      <PlanChart
        compact={compact}
        buckets={series.steps}
        granularity={series.granularity}
        line={{
          id: 'spent',
          name: 'Spent',
          slot: 0,
          start: 0,
          values: series.values,
          steps: series.added,
          counts: series.counts,
          noun: 'purchase',
          projection: series.projection ? { values: series.projection, name: 'At this pace' } : null,
        }}
        comparison={{ name: 'Even pace', values: series.even }}
        label={`${row.name}: spent so far against an even pace to ${formatMoneyWhole(row.limit)}`}
        legend={legend}
        columns={columns}
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 lg:short:mt-2">
        <p className="min-w-0 text-sm text-foreground-muted">{facts.join(' · ')}</p>
        <div className="flex items-center gap-4">
          {row.category && monthly && (
            <Link to="/dashboard/transactions" search={{ category: row.category, period: 'this-month' }} className={FOOT_LINK}>
              See purchases
            </Link>
          )}
          {enabled && (
            <button type="button" onClick={() => ask(`How is my ${row.name} budget going?`, 'insight')} className={FOOT_LINK}>
              <Icon name="sparkle" className="size-4" />
              Ask about this
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
