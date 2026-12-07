import type { Ref } from 'react'
import { useAskOrora } from '~/hooks/useAskOrora'
import { GoalCourse } from '~/components/charts/GoalCourse'
import { Icon } from '~/components/ui/Icon'
import { formatDay, formatMonthYearShort, monthKey, type IsoDate } from '~/lib/dates'
import { formatMoneyWhole } from '~/lib/money'
import type { GoalRow } from '~/lib/spending/insights'
import { goalAmounts, goalWords } from '~/lib/spending/plan-words'
import { DetailHead } from './DetailHead'
import { DetailHero } from './DetailHero'
import { DetailLead } from './DetailLead'
import { InterestPlan } from './InterestPlan'
import { FOOT_LINK } from './plan-classes'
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

/** What's still to go (or owed), the pace of the last three months, and the goal's course in time. */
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
      <DetailHero>{words.hero}</DetailHero>
      <DetailLead>
        <span className="num">{goalAmounts(row)}. </span>
        {words.line}
      </DetailLead>

      <div className="pt-7 pb-6 lg:pt-9 lg:pb-8 lg:short:pt-6 lg:short:pb-5">
        <GoalCourse row={row} asOf={asOf} />
      </div>

      {!saving && <InterestPlan row={row} asOf={asOf} onEdit={onEdit} />}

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
