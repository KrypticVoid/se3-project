import { Link } from '@tanstack/react-router'
import type { Ref } from 'react'
import { useAskOrora } from '~/hooks/useAskOrora'
import type { LegendItem } from '~/components/charts/PaceLegend'
import type { PaceColumn } from '~/components/charts/PaceTable'
import { Icon } from '~/components/ui/Icon'
import { formatMoney, formatMoneyWhole } from '~/lib/money'
import type { BudgetRow } from '~/lib/spending/insights'
import { budgetAmounts, budgetPeriod, budgetPlaces, budgetSeries, budgetWords } from '~/lib/spending/plan-words'
import * as messages from '~/paraglide/messages.js'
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
  const facts = [budgetPlaces(row), row.lastMonth !== null ? messages.plan_budget_fact_last_month({ amount: formatMoneyWhole(row.lastMonth) }) : null].filter(Boolean)
  // The sentence already says it for these: nothing spent, not started, or only regular payments.
  const amounts = row.phase === 'upcoming' || row.spent === 0 || words.word === messages.plan_budget_paid_for_month() ? null : budgetAmounts(row)
  const legend: LegendItem[] = [
    { key: 'spent', text: messages.plan_chart_spent(), slot: 0 },
    ...(series.projection ? [{ key: 'projection', text: messages.plan_chart_at_this_pace(), slot: 0 as const, dashed: true }] : []),
    { key: 'even', text: messages.plan_chart_even_pace(), previous: true },
  ]
  const whole = (value: number | null | undefined) => (value === null || value === undefined ? '–' : formatMoneyWhole(value))
  const columns: PaceColumn[] = [
    { key: 'step', header: messages.plan_table_spent(), cell: (i) => (series.values[i] === null ? '–' : formatMoney(series.added[i] ?? 0)) },
    { key: 'so-far', header: messages.plan_table_so_far(), cell: (i) => whole(series.values[i]), strong: true },
    ...(series.projection
      ? [{ key: 'projection', header: messages.plan_chart_at_this_pace(), cell: (i: number) => whole(series.values[i] === null ? series.projection?.[i] : null) }]
      : []),
    { key: 'even', header: messages.plan_chart_even_pace(), cell: (i) => whole(series.even[i]), edge: true },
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
        editLabel={messages.plan_budget_edit}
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
          name: messages.plan_chart_spent(),
          slot: 0,
          start: 0,
          values: series.values,
          steps: series.added,
          counts: series.counts,
          noun: 'purchase',
          projection: series.projection ? { values: series.projection, name: messages.plan_chart_at_this_pace() } : null,
        }}
        comparison={{ name: messages.plan_chart_even_pace(), values: series.even }}
        label={messages.plan_budget_chart_label({ name: row.name, amount: formatMoneyWhole(row.limit) })}
        legend={legend}
        columns={columns}
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 lg:short:mt-2">
        <p className="min-w-0 text-sm text-foreground-muted">{facts.join(' · ')}</p>
        <div className="flex items-center gap-4">
          {row.category && monthly && (
            <Link to="/dashboard/transactions" search={{ category: row.category, period: 'this-month' }} className={FOOT_LINK}>
              {messages.plan_budget_see_purchases()}
            </Link>
          )}
          {enabled && (
            <button type="button" onClick={() => ask(messages.plan_budget_ask({ name: row.name }), 'insight')} className={FOOT_LINK}>
              <Icon name="sparkle" className="size-4" />
              {messages.plan_ask_about_this()}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
