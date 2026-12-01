import { Link } from '@tanstack/react-router'
import type { ReactNode, Ref } from 'react'
import { useAskOrora } from '~/components/ai/AskOrora'
import GoalCourse from '~/components/charts/GoalCourse'
import PaceLine from '~/components/charts/PaceLine'
import { Icon } from '~/components/ui/Icon'
import { formatDay, formatMonthYearShort, monthKey, type IsoDate } from '~/lib/dates'
import { formatMoneyWhole } from '~/lib/money'
import type { BudgetRow, GoalRow } from '~/lib/spending/insights'
import { budgetAmounts, budgetPeriod, budgetPlaces, budgetSeries, budgetWords, goalAmounts, goalWords } from '~/lib/spending/plan-words'
import { PlanChip } from './PlanList'

/** Links in a detail's footer: quiet accent text, a full touch target on phones. */
const footLink = '-mx-2 inline-flex min-h-9 items-center gap-1 rounded-control px-2 text-sm font-medium text-accent-text hover:bg-accent-bg max-lg:min-h-11'

type HeadProps = { titleId: string; headingRef?: Ref<HTMLHeadingElement>; chip: ReactNode; title: string; sub: string; onEdit: () => void; editLabel: string }

/** Name and where it stands in time, with Edit at the end of the line. */
function DetailHead({ titleId, headingRef, chip, title, sub, onEdit, editLabel }: HeadProps) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {chip}
        <div className="min-w-0">
          {/* Focused when a phone opens the detail, so a screen reader starts here. */}
          <h2 id={titleId} ref={headingRef} tabIndex={-1} className="truncate text-[1.0625rem] leading-snug text-ink outline-none">
            {title}
          </h2>
          <p className="truncate text-sm text-foreground-muted">{sub}</p>
        </div>
      </div>
      <button type="button" onClick={onEdit} className="btn btn-ghost -mr-2 min-h-9 shrink-0 px-2.5 text-sm">
        <Icon name="pencil" className="size-4" />
        Edit<span className="sr-only"> {editLabel}</span>
      </button>
    </div>
  )
}

/** The one figure that matters, large and light. */
function Hero({ children, tone = 'ink' }: { children: ReactNode; tone?: 'ink' | 'over' }) {
  return (
    <p
      className={`mt-5 font-display text-[2.5rem] leading-[1.05] font-normal tracking-tight lg:text-[2.75rem] lg:short:mt-3 lg:short:text-[2.25rem] ${
        tone === 'over' ? 'text-danger-text' : 'text-ink'
      }`}
    >
      {children}
    </p>
  )
}

function Lead({ children }: { children: ReactNode }) {
  return <p className="mt-2 max-w-xl text-[0.9375rem] leading-relaxed text-foreground-secondary lg:short:mt-1.5">{children}</p>
}

/**
 * One budget, one story: how much is left (or over) in large type, a sentence
 * with the amounts and what that means per day, and a single chart of
 * spending so far against an even pace to the limit, dashed on to where the
 * day-to-day pace leads. Under it, where most of it went and last month's
 * figure, with a way to the purchases and to Ask ORORA.
 */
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
      <Hero tone={words.tone === 'over' ? 'over' : 'ink'}>{words.hero}</Hero>
      <Lead>
        {amounts && <span className="num">{amounts} </span>}
        {words.line}
      </Lead>

      {/* Large screens: the chart takes the panel's spare height, from 7rem on a short screen up to 30rem on a
          tall one; past that, the room goes above it, so the chart and its footer stay on the panel's foot. */}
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
            <Link to="/dashboard/transactions" search={{ category: row.category, period: 'this-month' }} className={footLink}>
              See purchases
            </Link>
          )}
          {enabled && (
            <button type="button" onClick={() => ask(`How is my ${row.name} budget going?`, 'insight')} className={footLink}>
              <Icon name="sparkle" className="size-4" />
              Ask about this
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** "Saving up, by May 2027", "Paying off", "Saving up, reached". */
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

/**
 * One goal: what's still to go (or still owed) in large type, a sentence on
 * the pace of the last three months and what it means for the date, and the
 * goal's course in time. One way to move it: add money, or record a payment.
 */
export function GoalDetail({
  row,
  asOf,
  titleId,
  headingRef,
  onEdit,
  onMove,
}: {
  row: GoalRow
  asOf: IsoDate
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
      <Hero>{words.hero}</Hero>
      <Lead>
        <span className="num">{goalAmounts(row)}. </span>
        {words.line}
      </Lead>

      {/* In a tall panel the course sits in the room between the sentence and the actions, a little above
          its middle (two parts of the spare room above, three below), where the eye expects the centre. */}
      <div className="flex flex-1 flex-col pt-7 pb-6 lg:pt-9 lg:pb-8 lg:short:pt-6 lg:short:pb-5">
        <div aria-hidden="true" className="grow-[2]" />
        <GoalCourse row={row} asOf={asOf} />
        <div aria-hidden="true" className="grow-[3]" />
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {!done && (
          <button type="button" onClick={onMove} className="btn btn-secondary px-4 text-sm max-lg:flex-1">
            <Icon name="plus" className="size-4" />
            {saving ? 'Add money' : 'Record a payment'}
          </button>
        )}
        {fact && <p className="text-sm text-foreground-muted">{fact}</p>}
        {enabled && (
          <button type="button" onClick={() => ask(`How is my ${row.goal.name} goal going?`, 'insight')} className={`${footLink} lg:ml-auto`}>
            <Icon name="sparkle" className="size-4" />
            Ask about this
          </button>
        )}
      </div>
    </div>
  )
}
