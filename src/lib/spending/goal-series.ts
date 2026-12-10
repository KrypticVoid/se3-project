import { addDays, addMonths, daysBetween, endOfMonth, formatDay, formatMonthShort, monthsBetween, weekday, type IsoDate } from '~/lib/dates'
import { roundCents } from '~/lib/money'
import { DAYS_PER_MONTH } from './dashboard/goals'
import type { GoalRow } from './insights'
import type { Granularity } from './periods'

export type GoalStep = { key: string; label: string; from: IsoDate; to: IsoDate }

export type GoalSeries = {
  steps: GoalStep[]
  granularity: Granularity
  /** Where it stood when tracking began: savings already put by, or nothing of a debt paid off. */
  start: number
  /** Saved (or paid off) by each step's end, up to the step holding today; null after it. */
  values: (number | null)[]
  /** What each step added, and on how many days something moved it. */
  added: number[]
  counts: number[]
  /** From today's step until the recent pace reaches the goal; null when it isn't heading there. */
  projection: (number | null)[] | null
  /** With a due date: an even climb from the day it was set up to the whole goal on that date. */
  even: (number | null)[] | null
  /** The whole goal: the amount to save, or the debt as it started. */
  target: number
}

/** Up to about six months reads week by week; longer, month by month. */
const WEEKLY_UP_TO = 183
/** Never shorter than this, so a goal set up yesterday still has room to show where it's going. */
const MIN_DAYS = 60

/** Its course from when tracking began to the later of the due date and where the pace gets it. */
export function goalSeries(row: GoalRow, asOf: IsoDate): GoalSeries {
  const { goal } = row
  const done = row.remaining <= 0
  const target = goal.target
  const start = goal.kind === 'save' ? goal.startAmount : 0
  const from = row.since < asOf ? row.since : asOf
  const due = goal.dueDate ?? null
  const finish = done ? row.reachedOn : row.projectedDate
  let to = [due, finish].reduce<IsoDate>((latest, date) => (date !== null && date > latest ? date : latest), addMonths(asOf, 1))
  if (daysBetween(from, to) < MIN_DAYS) to = addDays(from, MIN_DAYS - 1)

  const granularity: Granularity = daysBetween(from, to) <= WEEKLY_UP_TO ? 'week' : 'month'
  const steps: GoalStep[] = []
  if (granularity === 'week') {
    for (let monday = addDays(from, -weekday(from)); monday <= to; monday = addDays(monday, 7)) {
      const stepFrom = monday < from ? from : monday
      const end = addDays(monday, 6)
      steps.push({ key: stepFrom, label: formatDay(stepFrom), from: stepFrom, to: end > to ? to : end })
    }
  } else {
    // Across a new year, each month says which year it's in ("Mar ’27").
    const yearly = from.slice(0, 4) !== to.slice(0, 4)
    for (const month of monthsBetween(from, to)) {
      const first = `${month}-01` as IsoDate
      const last = endOfMonth(first)
      steps.push({
        key: month,
        label: yearly ? `${formatMonthShort(month)} ’${month.slice(2, 4)}` : formatMonthShort(month),
        from: first < from ? from : first,
        to: last > to ? to : last,
      })
    }
  }

  const levelBy = (day: IsoDate) => row.history.findLast((point) => point.date <= day)?.level ?? start
  const values = steps.map((step) => (step.from <= asOf ? levelBy(step.to < asOf ? step.to : asOf) : null))
  const added = values.map((value, i) => (value === null ? 0 : value - (i === 0 ? start : (values[i - 1] ?? start))))
  const counts = steps.map((step) => row.history.filter((point) => point.date >= step.from && point.date <= step.to && point.date <= asOf).reduce((total, point) => total + point.moves, 0))

  // The dashed line leaves from where it stands today and stops in the step it gets there.
  const today = values.findLastIndex((value) => value !== null)
  const now = values[today]
  let projection: (number | null)[] | null = null
  if (!done && row.pace !== null && row.pace > 0 && row.projectedDate && now !== null && now !== undefined) {
    const pace = row.pace
    const reached = row.projectedDate
    projection = steps.map((step, i) => {
      if (i < today) return null
      if (i === today) return now
      if ((steps[i - 1]?.to ?? step.from) >= reached) return null
      if (step.to >= reached) return target
      return Math.min(target, roundCents(now + (pace * (daysBetween(asOf, step.to) - 1)) / DAYS_PER_MONTH))
    })
  }

  // Measured from the day it was set up, as its on-track status is; moves linked from before that sit outside it.
  let even: (number | null)[] | null = null
  if (!done && due) {
    const span = Math.max(1, daysBetween(goal.createdAt, due) - 1)
    const climb = steps.map((step) => {
      if (step.from > due || step.to < goal.createdAt) return null
      const day = step.to < due ? step.to : due
      const share = Math.min(1, Math.max(0, (daysBetween(goal.createdAt, day) - 1) / span))
      return roundCents(start + (target - start) * share)
    })
    if (climb.some((value) => value !== null)) even = climb
  }

  return { steps, granularity, start, values, added, counts, projection, even, target }
}
