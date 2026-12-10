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
import * as messages from '~/paraglide/messages.js'
import { DetailHead } from './DetailHead'
import { DetailHero } from './DetailHero'
import { DetailLead } from './DetailLead'
import { InterestPlan } from './InterestPlan'
import { FOOT_LINK } from './plan-classes'
import { PlanChart } from './PlanChart'
import { PlanChip } from './PlanChip'

/** "Saving up, by May 2027", "Paying off, no date set", "Saving up, done". */
function goalSub(row: GoalRow) {
  const saving = row.goal.kind === 'save'
  if (row.remaining <= 0) return saving ? messages.plan_goal_sub_save_done() : messages.plan_goal_sub_debt_done()
  if (!row.goal.dueDate) return saving ? messages.plan_goal_sub_save_no_date() : messages.plan_goal_sub_debt_no_date()
  const date = formatMonthYearShort(monthKey(row.goal.dueDate))
  return saving ? messages.plan_goal_sub_save_by({ date }) : messages.plan_goal_sub_debt_by({ date })
}

/** "R 2 500 in this month", "R 2 000 paid this month", "Last moved on 03 Nov". */
function goalFact(row: GoalRow) {
  const saving = row.goal.kind === 'save'
  if (row.thisMonth > 0) {
    const amount = formatMoneyWhole(row.thisMonth)
    return saving ? messages.plan_goal_fact_in({ amount }) : messages.plan_goal_fact_paid({ amount })
  }
  return row.lastActivity ? messages.plan_goal_fact_last_moved({ date: formatDay(row.lastActivity) }) : null
}

/** "Holiday fund: saved so far, and at your recent pace, against an even pace to R 30 000 by May 2027". */
function chartLabel(row: GoalRow, paced: boolean, evenBy: string | null, amount: string) {
  const name = row.goal.name
  if (row.goal.kind === 'save') {
    if (evenBy) {
      const inputs = { name, amount, date: evenBy }
      return paced ? messages.plan_goal_chart_label_save_pace_even(inputs) : messages.plan_goal_chart_label_save_even(inputs)
    }
    return paced ? messages.plan_goal_chart_label_save_pace({ name, amount }) : messages.plan_goal_chart_label_save({ name, amount })
  }
  if (evenBy) {
    const inputs = { name, amount, date: evenBy }
    return paced ? messages.plan_goal_chart_label_debt_pace_even(inputs) : messages.plan_goal_chart_label_debt_even(inputs)
  }
  return paced ? messages.plan_goal_chart_label_debt_pace({ name, amount }) : messages.plan_goal_chart_label_debt({ name, amount })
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
  const lineName = saving ? messages.plan_goal_chart_saved() : messages.plan_goal_chart_paid_off()
  const dueMonth = row.goal.dueDate ? formatMonthYearShort(monthKey(row.goal.dueDate)) : null
  const evenName = dueMonth ? messages.plan_chart_even_pace_to({ date: dueMonth }) : messages.plan_chart_even_pace()
  const whole = formatMoneyWhole(series.target)
  const label = chartLabel(row, Boolean(series.projection), series.even && dueMonth ? dueMonth : null, whole)
  const legend: LegendItem[] = [
    { key: 'line', text: lineName, slot: 0 },
    ...(series.projection ? [{ key: 'projection', text: messages.plan_chart_at_this_pace(), slot: 0 as const, dashed: true }] : []),
    ...(series.even ? [{ key: 'even', text: evenName, previous: true }] : []),
  ]
  const cell = (value: number | null | undefined) => (value === null || value === undefined ? '–' : formatMoneyWhole(value))
  const columns: PaceColumn[] = [
    {
      key: 'step',
      header: saving ? messages.plan_goal_table_added() : messages.plan_goal_table_paid(),
      cell: (i: number) => (series.values[i] === null ? '–' : formatMoney(series.added[i] ?? 0)),
    },
    {
      key: 'so-far',
      header: saving ? messages.plan_goal_table_saved_so_far() : messages.plan_goal_table_paid_off_so_far(),
      cell: (i: number) => cell(series.values[i]),
      strong: true,
    },
    ...(series.projection
      ? [{ key: 'projection', header: messages.plan_chart_at_this_pace(), cell: (i: number) => cell(series.values[i] === null ? series.projection?.[i] : null) }]
      : []),
    ...(series.even ? [{ key: 'even', header: evenName, cell: (i: number) => cell(series.even?.[i]) }] : []),
  ].map((column, index, all) => ({ ...column, edge: index === all.length - 1 }))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DetailHead
        titleId={titleId}
        headingRef={headingRef}
        chip={<PlanChip chip={saving ? 'savings' : 'debt'} className="size-9" />}
        title={row.goal.name}
        sub={goalSub(row)}
        onEdit={onEdit}
        editLabel={messages.plan_goal_edit}
      />
      <DetailHero>{words.hero}</DetailHero>
      <DetailLead>
        <span className="num">{goalAmounts(row)} </span>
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
          projection: series.projection ? { values: series.projection, name: messages.plan_chart_at_this_pace() } : null,
        }}
        comparison={series.even ? { name: evenName, values: series.even, start: series.start } : null}
        target={{ value: series.target, label: saving ? messages.plan_goal_chart_target_save({ amount: whole }) : messages.plan_goal_chart_target_debt({ amount: whole }) }}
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
            {saving ? messages.plan_goal_add_money() : messages.plan_goal_record_payment()}
          </button>
        )}
        {fact && <p className="text-sm text-foreground-muted">{fact}</p>}
        {enabled && (
          <button type="button" onClick={() => ask(messages.plan_goal_ask({ name: row.goal.name }), 'insight')} className={`${FOOT_LINK} lg:ml-auto`}>
            <Icon name="sparkle" className="size-4" />
            {messages.plan_ask_about_this()}
          </button>
        )}
      </div>
    </div>
  )
}
