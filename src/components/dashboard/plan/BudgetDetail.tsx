import { Link } from '@tanstack/react-router'
import type { Ref } from 'react'
import { useAskOrora } from '~/hooks/useAskOrora'
import { PaceLine } from '~/components/charts/PaceLine'
import { Icon } from '~/components/ui/Icon'
import { formatMoneyWhole } from '~/lib/money'
import type { BudgetRow } from '~/lib/spending/insights'
import { budgetAmounts, budgetPeriod, budgetPlaces, budgetSeries, budgetWords } from '~/lib/spending/plan-words'
import { DetailHead } from './DetailHead'
import { DetailHero } from './DetailHero'
import { DetailLead } from './DetailLead'
import { FOOT_LINK } from './plan-classes'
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

      {/* Large screens: the chart takes the spare height up to 30rem; beyond that the room goes above it. */}
      <div className={compact ? 'mt-5 h-44' : 'mt-5 flex min-h-28 flex-1 flex-col justify-end lg:short:mt-3'}>
        <div className={compact ? 'h-full' : 'max-h-[30rem] min-h-28 flex-1'}>
          <PaceLine
            buckets={series.steps}
            granularity={series.granularity}
            lines={[
              {
                id: 'spent',
                name: 'Spent',
                slot: 0,
                start: 0,
                values: series.values,
                steps: series.added,
                counts: series.counts,
                noun: 'purchase',
                projection: series.projection ? { values: series.projection, name: 'At this pace' } : null,
              },
            ]}
            comparison={{ name: 'Even pace', values: series.even }}
            label={`${row.name}: spent so far against an even pace to ${formatMoneyWhole(row.limit)}`}
          />
        </div>
      </div>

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
