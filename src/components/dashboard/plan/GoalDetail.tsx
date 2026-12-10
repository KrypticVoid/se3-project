import type { Ref } from 'react'
import { useAskOrora } from '~/hooks/useAskOrora'
import type { LegendItem } from '~/components/charts/PaceLegend'
import type { PaceColumn } from '~/components/charts/PaceTable'
import { Icon } from '~/components/ui/Icon'
import { formatDay, formatMonthYearShort, monthKey, type IsoDate } from '~/lib/dates'
import { formatMoney, formatMoneyWhole } from '~/lib/money'
import { goalSeries } from '~/lib/spending/goal-series'
import type { GoalRow } from '~/lib/spending/insights'
import { goalAmounts, goalWords } from '~/lib/spending/plan-words'
import { DetailHead } from './DetailHead'
import { DetailHero } from './DetailHero'
import { DetailLead } from './DetailLead'
import { InterestPlan } from './InterestPlan'
import { FOOT_LINK } from './plan-classes'
import { PlanChart } from './PlanChart'
import { PlanChip } from './PlanChip'

/** "Saving up, by May 2027", "Paying off, no date set", "Saving up, done". */
function goalSub(row: GoalRow) {
  const kind = row.goal.kind === 'save' ? 'Saving up' : 'Paying off'
  if (row.remaining <= 0) return `${kind}, done`
  return row.goal.dueDate ? `${kind}, by ${formatMonthYearShort(monthKey(row.goal.dueDate))}` : `${kind}, no date set`
}

/** "R 2 500 in this month", "R 2 000 paid this month", "Last moved on 03 Nov". */
function goalFact(row: GoalRow) {
  const saving = row.goal.kind === 'save'
  if (row.thisMonth > 0) return `${formatMoneyWhole(row.thisMonth)} ${saving ? 'in' : 'paid'} this month`
  return row.lastActivity ? `Last moved on ${formatDay(row.lastActivity)}` : null
}

/** What's still to go (or owed), and its climb so far against an even pace to the due date, as budgets show spending. */
export function GoalDetail({
  row,
  asOf,
  compact,
  titleId,
  headingRef,
  onEdit,
  onMove,
}: {
  row: GoalRow
  asOf: IsoDate
  compact: boolean
  titleId: string
  headingRef?: Ref<HTMLHeadingElement>
  onEdit: () => void
  onMove: () => void
}) {
  const { enabled, ask } = useAskOrora()
  const words = goalWords(row, asOf)
  const saving = row.goal.kind === 'save'
  const done = row.remaining <= 0
  const fact = goalFact(row)

  // Both kinds climb: savings put by, or the part of a debt paid off, towards the whole of it.
  const series = goalSeries(row, asOf)
  const lineName = saving ? 'Saved' : 'Paid off'
  const dueMonth = row.goal.dueDate ? formatMonthYearShort(monthKey(row.goal.dueDate)) : null
  const evenName = dueMonth ? `Even pace to ${dueMonth}` : 'Even pace'
  const whole = formatMoneyWhole(series.target)
  const label = [
    `${row.goal.name}: ${saving ? 'saved' : 'paid off'} so far`,
    series.projection ? 'and at your recent pace' : null,
    series.even && dueMonth ? `against an even pace to ${whole} by ${dueMonth}` : `towards ${whole}`,
  ]
    .filter(Boolean)
    .join(', ')
  const legend: LegendItem[] = [
    { key: 'line', text: lineName, slot: 0 },
    ...(series.projection ? [{ key: 'projection', text: 'At this pace', slot: 0 as const, dashed: true }] : []),
    ...(series.even ? [{ key: 'even', text: evenName, previous: true }] : []),
  ]
  const cell = (value: number | null | undefined) => (value === null || value === undefined ? '–' : formatMoneyWhole(value))
  const columns: PaceColumn[] = [
    { key: 'step', header: saving ? 'Added' : 'Paid', cell: (i: number) => (series.values[i] === null ? '–' : formatMoney(series.added[i] ?? 0)) },
    { key: 'so-far', header: `${lineName} so far`, cell: (i: number) => cell(series.values[i]), strong: true },
    ...(series.projection
      ? [{ key: 'projection', header: 'At this pace', cell: (i: number) => cell(series.values[i] === null ? series.projection?.[i] : null) }]
      : []),
    ...(series.even ? [{ key: 'even', header: evenName, cell: (i: number) => cell(series.even?.[i]) }] : []),
  ].map((column, k, all) => ({ ...column, edge: k === all.length - 1 }))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DetailHead
        titleId={titleId}
        headingRef={headingRef}
        chip={<PlanChip chip={saving ? 'savings' : 'debt'} className="size-9" />}
        title={row.goal.name}
        sub={goalSub(row)}
        onEdit={onEdit}
        editLabel={`the ${row.goal.name} goal`}
      />
      <DetailHero>{words.hero}</DetailHero>
      <DetailLead>
        <span className="num">{goalAmounts(row)}. </span>
        {words.line}
      </DetailLead>

      <PlanChart
        compact={compact}
        buckets={series.steps}
        granularity={series.granularity}
        line={{
          id: 'goal',
          name: lineName,
          slot: 0,
          start: series.start,
          values: series.values,
          steps: series.added,
          counts: series.counts,
          noun: saving ? 'deposit' : 'payment',
          projection: series.projection ? { values: series.projection, name: 'At this pace' } : null,
        }}
        comparison={series.even ? { name: evenName, values: series.even, start: series.start } : null}
        target={{ value: series.target, label: `${saving ? 'Goal' : 'Whole debt'} ${whole}` }}
        // Month labels carry their year ("Mar ’27"), so they need a little more room.
        labelSpacing={series.granularity === 'month' ? 56 : undefined}
        label={label}
        legend={legend}
        columns={columns}
      />

      <div className="mt-5 lg:short:mt-3">{!saving && <InterestPlan row={row} asOf={asOf} onEdit={onEdit} />}</div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {!done && (
          <button type="button" onClick={onMove} className="btn btn-secondary px-4 text-sm max-lg:flex-1">
            <Icon name="plus" className="size-4" />
            {saving ? 'Add money' : 'Record a payment'}
          </button>
        )}
        {fact && <p className="text-sm text-foreground-muted">{fact}</p>}
        {enabled && (
          <button type="button" onClick={() => ask(`How is my ${row.goal.name} goal going?`, 'insight')} className={`${FOOT_LINK} lg:ml-auto`}>
            <Icon name="sparkle" className="size-4" />
            Ask about this
          </button>
        )}
      </div>
    </div>
  )
}
