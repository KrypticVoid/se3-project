import {
  addDays,
  daysBetween,
  dayOfMonth,
  formatDay,
  formatDayYear,
  formatMonthName,
  formatMonthShort,
  formatMonthYearShort,
  monthKey,
  weekday,
  type IsoDate,
} from '~/lib/dates'
import { formatMoney, formatMoneyWholeOrCents, roundCents, roundDownCents } from '~/lib/money'
import type { BudgetRow, Dashboard, GoalRow } from './insights'

// Budgets and goals in plain words, for the Budgets & goals page and the
// overview. Pure, so every state can be tested. No percentages anywhere: the
// owner asked for words and amounts, not meters.

/** Only "over" and "warn" are coloured; everything else reads quietly. */
export type Tone = 'over' | 'warn' | 'quiet'

export type Words = {
  /** A few words for the end of a list row: "R 905 left", "Tight", "Early". */
  word: string
  tone: Tone
  /** The big figure in the detail: "R 136 left", "R 849 over", "R 22 000 to go". */
  hero: string
  /** One sentence beside it that adds what the hero doesn't say. */
  line: string
}

// Whole rands, unless that would read "R 0" for something that isn't nothing (R 0,30 over).
const money = formatMoneyWholeOrCents
/** A daily allowance in whole rands, rounded down so following it never takes a budget over. */
const perDay = (cents: number) => money(roundDownCents(cents, 100))
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "Groceries", "Groceries and Transport", "Groceries, Transport and 2 more". */
export function listNames(names: string[]) {
  if (names.length <= 2) return names.join(' and ')
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
}

/* ---------------------------------------------------------------- budgets */

/** "About R 100 a day for 9 days." — or, on the window's last day, that what's left is for today. */
function perDayLine(row: BudgetRow) {
  const days = row.daysLeft + 1
  if (days <= 1) {
    return row.budget.period.kind === 'monthly'
      ? `That’s for today, the last day of ${formatMonthName(monthKey(row.window.to))}.`
      : 'That’s for today, its last day.'
  }
  return `About ${perDay(row.perDay ?? 0)} a day for ${plural(days, 'day')}.`
}

/** "R 4 764,32 of R 4 900,00 spent", to the cent like a bank, so the amounts are always on screen, touch included. */
export const budgetAmounts = (row: BudgetRow) => `${formatMoney(row.spent)} of ${formatMoney(row.limit)} spent`

/**
 * How a budget is going, in words. The states, first match wins: not started,
 * over, ended, heading over at this pace, tight, regular payments only,
 * untouched, and fine.
 */
export function budgetWords(row: BudgetRow): Words {
  const left = money(Math.max(0, row.remaining))
  const monthly = row.budget.period.kind === 'monthly'

  if (row.phase === 'upcoming') {
    const each = row.limit / Math.max(1, row.windowDays)
    return {
      word: `Starts ${formatDay(row.window.from)}`,
      tone: 'quiet',
      hero: `${money(row.limit)} to spend`,
      line:
        row.windowDays > 1
          ? `${plural(row.windowDays, 'day')} from ${formatDay(row.window.from)}, about ${perDay(each)} a day.`
          : `For one day, ${formatDay(row.window.from)}.`,
    }
  }

  if (row.phase === 'ended') {
    const difference = Math.abs(row.remaining)
    const verdict = row.remaining > 0 ? `${money(difference)} under` : row.remaining < 0 ? `${money(difference)} over` : 'Right on budget'
    return { word: verdict, tone: 'quiet', hero: verdict, line: `It ended on ${formatDayYear(row.window.to)}.` }
  }

  if (row.status === 'over') {
    const over = `${money(row.spent - row.limit)} over`
    return {
      word: over,
      tone: 'over',
      hero: over,
      // Where it goes from here, calmly: a fresh month, or how long the stretch still runs.
      line: monthly
        ? `It starts afresh on ${formatDay(addDays(row.window.to, 1))}.`
        : row.daysLeft > 0
          ? `It runs until ${formatDay(row.window.to)}.`
          : 'Today is its last day.',
    }
  }

  if (row.status === 'near' && row.projected > row.limit) {
    return {
      word: 'Heading over',
      tone: 'warn',
      hero: `${left} left`,
      line: `At this pace, about ${money(row.projected)} by ${formatDay(row.window.to)}.`,
    }
  }

  if (row.status === 'near') {
    return { word: 'Tight', tone: 'warn', hero: `${left} left`, line: perDayLine(row) }
  }

  // Only regular payments so far (rent, a subscription): nothing more is likely this month.
  if (monthly && row.spent > 0 && row.fixed === row.spent) {
    return {
      word: 'Paid for the month',
      tone: 'quiet',
      hero: 'Paid for the month',
      line: `${money(row.fixed)} in regular payments went through, and nothing else so far.`,
    }
  }

  if (row.spent === 0) {
    const days = row.daysLeft + 1
    return {
      word: 'Untouched',
      tone: 'quiet',
      hero: `${left} left`,
      line:
        days > 1
          ? `Nothing spent yet: about ${perDay(row.perDay ?? 0)} a day for ${plural(days, 'day')}.`
          : `Nothing spent yet, and today is ${monthly ? `the last day of ${formatMonthName(monthKey(row.window.to))}` : 'its last day'}.`,
    }
  }

  return { word: `${left} left`, tone: 'quiet', hero: `${left} left`, line: perDayLine(row) }
}

/**
 * Where a budget's window sits: "November, 11 days left", "20 Nov – 10 Dec 2026".
 * Days left count today, as the per-day amount does, so the two always agree.
 */
export function budgetPeriod(row: BudgetRow) {
  const range = `${formatDay(row.window.from)} – ${formatDayYear(row.window.to)}`
  if (row.phase !== 'active') return range
  const togo = row.daysLeft === 0 ? 'last day' : `${plural(row.daysLeft + 1, 'day')} left`
  return row.budget.period.kind === 'monthly' ? `${formatMonthName(monthKey(row.window.from))}, ${togo}` : `${range}, ${togo}`
}

/** "Mostly at Takealot and Woolworths". */
export function budgetPlaces(row: BudgetRow) {
  return row.topMerchants.length ? `Mostly at ${listNames(row.topMerchants.map((m) => m.merchant))}` : null
}

/** The month's budgets as one sentence, with at most one quieter line under it. */
export type Sentence = { text: string; note: string | null }

/**
 * The page's verdict in one sentence. Its totals cover the monthly category
 * budgets only: a budget without a category (say, Date nights) counts
 * purchases that are also in a category budget, and adding both would count
 * that money twice.
 */
export function planSentence(d: Pick<Dashboard, 'budgets' | 'empty'>): Sentence {
  const b = d.budgets
  const month = formatMonthName(b.month)
  const monthTotal = Object.values(b.monthSpent).reduce((total, v) => total + v, 0)

  if (d.empty && b.rows.length === 0) {
    return { text: 'Set a budget now, or wait until a few weeks of spending are in and ORORA will suggest some.', note: null }
  }

  const active = b.rows.filter((r) => r.phase === 'active')
  const seen = new Set<string>()
  const counted = active.filter((r) => {
    if (r.budget.period.kind !== 'monthly' || r.category === null || seen.has(r.category)) return false
    seen.add(r.category)
    return true
  })

  if (counted.length === 0) {
    if (b.rows.length === 0) {
      return monthTotal > 0
        ? { text: `None of ${month}’s ${money(monthTotal)} has a budget yet.`, note: null }
        : { text: `Nothing spent in ${month} yet, and no budgets set.`, note: null }
    }
    // Only budgets outside the monthly categories (a trip, Date nights): say how they're doing instead.
    const over = active.filter((r) => r.status === 'over')
    const heading = active.filter((r) => r.status === 'near')
    if (over.length) return { text: `${listNames(over.map((r) => r.name))} ${over.length === 1 ? 'is' : 'are'} over.`, note: null }
    if (heading.length) return { text: `${listNames(heading.map((r) => r.name))} ${heading.length === 1 ? 'is' : 'are'} getting close.`, note: null }
    return { text: active.length ? 'Every budget is on track.' : 'No budget is running right now.', note: null }
  }

  const limit = counted.reduce((total, r) => total + r.limit, 0)
  const spent = counted.reduce((total, r) => total + r.spent, 0)
  const over = counted.filter((r) => r.status === 'over').sort((a, x) => x.spent - x.limit - (a.spent - a.limit))

  if (spent > limit) {
    const names = over.map((r) => r.name)
    const who =
      names.length === 0
        ? ''
        : names.length === 1
          ? ` ${names[0]} went over.`
          : names.length === 2
            ? ` ${names[0]} and ${names[1]} went over.`
            : ` ${names[0]} and ${names[1]} went over the most.`
    return { text: `${money(spent - limit)} over across your budgets.${who}`, note: null }
  }

  const left = limit - spent
  const daysLeft = b.daysInMonth - b.day
  const text =
    daysLeft === 0
      ? `${money(left)} left across your budgets for today, the last day of ${month}.`
      : `${money(left)} left across your budgets, about ${perDay(left / (daysLeft + 1))} a day for ${plural(daysLeft + 1, 'day')}.`

  // One quieter line: what's already over, else what's heading that way, else spending with no budget.
  const allOver = active.filter((r) => r.status === 'over')
  const heading = active.filter((r) => r.status === 'near' && r.projected > r.limit)
  const covered = new Set<string>(counted.flatMap((r) => r.category ?? []))
  const unbudgeted = Object.entries(b.monthSpent)
    .filter(([category]) => !covered.has(category))
    .reduce((total, [, v]) => total + v, 0)
  const note = allOver.length
    ? allOver.length === 1
      ? `${allOver[0]!.name} is ${money(allOver[0]!.spent - allOver[0]!.limit)} over.`
      : `${listNames(allOver.map((r) => r.name))} are over.`
    : heading.length
      ? `${listNames(heading.map((r) => r.name))} could go over at this pace.`
      : unbudgeted > 0
        ? `${money(unbudgeted)} of ${month}’s spending has no budget.`
        : null
  return { text, note }
}

/* ------------------------------------------------------------------ goals */

/** "Mar 2027". */
const monthYear = (date: IsoDate) => formatMonthYearShort(monthKey(date))
/** "May", or "May 2028" when it's not the same year as `beside`. */
const monthBeside = (date: IsoDate, beside: IsoDate) =>
  date.slice(0, 4) === beside.slice(0, 4) ? formatMonthShort(monthKey(date)) : monthYear(date)
/** Whole calendar months from one date's month to another's. */
const monthsApart = (from: IsoDate, to: IsoDate) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + (Number(to.slice(5, 7)) - Number(from.slice(5, 7)))

/** "R 22 000 to go", "R 14 000 still owed", "R 30 000 saved", "Paid off". */
export function goalHero(row: GoalRow) {
  const saving = row.goal.kind === 'save'
  if (row.remaining <= 0) return saving ? `${money(row.current)} saved` : 'Paid off'
  return saving ? `${money(row.remaining)} to go` : `${money(row.current)} still owed`
}

/** "R 8 000,00 of R 30 000,00 saved", "R 4 000,00 of R 18 000,00 paid off": to the cent, like a bank. */
export function goalAmounts(row: GoalRow) {
  return row.goal.kind === 'save'
    ? `${formatMoney(row.current)} of ${formatMoney(row.goal.target)} saved`
    : `${formatMoney(Math.max(0, row.goal.target - row.current))} of ${formatMoney(row.goal.target)} paid off`
}

/**
 * How a goal is going, in words: reached, early, on time, late at this pace,
 * past its date, just started, or not moving, with when it gets there at the
 * pace of the last three months.
 */
export function goalWords(row: GoalRow, asOf: IsoDate): Words {
  const { goal } = row
  const saving = goal.kind === 'save'
  const hero = goalHero(row)
  const ready = saving ? 'ready' : 'paid off'

  if (row.remaining <= 0) {
    return {
      word: saving ? 'Reached' : 'Paid off',
      tone: 'quiet',
      hero,
      line: row.reachedOn ? `${saving ? 'Reached' : 'Paid off'} on ${formatDayYear(row.reachedOn)}.` : 'All done.',
    }
  }

  const due = goal.dueDate ?? null
  const needs = due && row.monthlyNeeded !== null ? `Making ${monthBeside(due, asOf)} takes about ${money(row.monthlyNeeded)} a month.` : null
  const lately = row.pace !== null && row.pace > 0 ? `About ${money(row.pace)} a month lately` : null
  const projected = row.projectedDate

  if (due && asOf > due) {
    return {
      word: 'Past its date',
      tone: 'warn',
      hero,
      line: projected
        ? `It was due ${monthYear(due)}. ${lately}, ${ready} around ${monthYear(projected)}.`
        : `It was due ${monthYear(due)}.`,
    }
  }

  if (row.pace === null) {
    return {
      word: 'Just started',
      tone: 'quiet',
      hero,
      line: needs ?? 'ORORA can say when you’ll get there after a couple of weeks of progress.',
    }
  }

  if (row.pace <= 0) {
    const still = row.pace < 0 ? (saving ? 'More came out than went in lately.' : 'It has grown lately.') : saving ? 'Nothing added lately.' : 'No payments lately.'
    return { word: 'Not moving yet', tone: 'quiet', hero, line: needs ? `${still} ${needs}` : still }
  }

  if (!projected) {
    // Moving, but more than ten years out at this pace.
    return due
      ? { word: 'Late at this pace', tone: 'warn', hero, line: `${lately}: more than ten years away at this pace. ${needs ?? ''}`.trim() }
      : { word: 'Years away', tone: 'quiet', hero, line: `${lately}: more than ten years away at this pace.` }
  }

  if (!due) {
    return { word: `Around ${monthYear(projected)}`, tone: 'quiet', hero, line: `${lately}, ${ready} around ${monthYear(projected)}.` }
  }

  const ahead = monthsApart(projected, due)
  if (projected <= due && ahead >= 1) {
    return {
      word: 'Early',
      tone: 'quiet',
      hero,
      line: `${lately}, ${ready} around ${monthYear(projected)}, ${plural(ahead, 'month')} before ${monthBeside(due, projected)}.`,
    }
  }
  if (projected <= due || ahead === 0) {
    return { word: 'On time', tone: 'quiet', hero, line: `${lately}, ${ready} around ${monthYear(projected)}, right on time.` }
  }
  return { word: 'Late at this pace', tone: 'warn', hero, line: `${lately}, ${ready} around ${monthYear(projected)}. ${needs ?? ''}`.trim() }
}

/** The goals tab's verdict: what's still to save and still owed, and which goal runs late. */
export function goalSentence(goals: GoalRow[], asOf: IsoDate): Sentence {
  if (goals.length === 0) return { text: 'Save up for something, or track a debt as you pay it off.', note: null }
  const open = goals.filter((g) => g.remaining > 0)
  if (open.length === 0) return { text: 'Every goal is reached. Time to set the next one?', note: null }

  const saving = open.filter((g) => g.goal.kind === 'save')
  const owing = open.filter((g) => g.goal.kind === 'debt')
  const toSave = saving.reduce((total, g) => total + g.remaining, 0)
  const owed = owing.reduce((total, g) => total + g.current, 0)
  const savePart = saving.length === 1 ? `${money(toSave)} still to save for ${saving[0]!.goal.name}` : `${money(toSave)} still to save across ${saving.length} goals`
  const owePart = owing.length === 1 ? `${money(owed)} still owed on ${owing[0]!.goal.name}` : `${money(owed)} still owed across ${owing.length} debts`
  const text = saving.length && owing.length ? `${savePart}, and ${owePart}.` : saving.length ? `${savePart}.` : `${owePart}.`

  const late = open.filter((g) => goalWords(g, asOf).tone === 'warn').map((g) => g.goal.name)
  const early = open.filter((g) => goalWords(g, asOf).word === 'Early').map((g) => g.goal.name)
  const note = late.length
    ? `${listNames(late)} ${late.length === 1 ? 'is' : 'are'} running late at this pace.`
    : early.length
      ? `${listNames(early)} ${early.length === 1 ? 'is' : 'are'} ahead of ${early.length === 1 ? 'its date' : 'their dates'}.`
      : null
  return { text, note }
}

/* ----------------------------------------------------------------- groups */

export type PlanGroup<T> = { id: 'look' | 'track' | 'dated' | 'saving' | 'paying' | 'done'; label: string; rows: T[]; folded: boolean }

const ATTENTION = { over: 0, near: 1, ok: 2 } as const

/**
 * Budgets in the order a person would look at them: those that need a look
 * (over, heading over, tight), the monthly ones on track, trips and one-offs
 * (dated, still to come or running fine), and finished ones, folded away.
 */
export function budgetGroups(rows: BudgetRow[]): PlanGroup<BudgetRow>[] {
  const active = rows.filter((r) => r.phase === 'active')
  const look = active
    .filter((r) => r.status !== 'ok')
    .sort((a, b) => ATTENTION[a.status] - ATTENTION[b.status] || (a.status === 'over' ? b.spent - b.limit - (a.spent - a.limit) : b.ratio - a.ratio))
  const track = active.filter((r) => r.status === 'ok' && r.budget.period.kind === 'monthly').sort((a, b) => b.ratio - a.ratio)
  const dated = rows
    .filter((r) => r.budget.period.kind === 'dates' && r.phase !== 'ended' && !(r.phase === 'active' && r.status !== 'ok'))
    .sort((a, b) => a.window.from.localeCompare(b.window.from))
  const done = rows.filter((r) => r.phase === 'ended').sort((a, b) => b.window.to.localeCompare(a.window.to))
  return [
    { id: 'look' as const, label: 'Needs a look', rows: look, folded: false },
    { id: 'track' as const, label: 'On track', rows: track, folded: false },
    { id: 'dated' as const, label: 'Trips and one-offs', rows: dated, folded: false },
    { id: 'done' as const, label: 'Finished', rows: done, folded: true },
  ].filter((g) => g.rows.length > 0)
}

/** Goals by kind, the ones running late first; reached ones folded away under Finished. */
export function goalGroups(rows: GoalRow[], asOf: IsoDate): PlanGroup<GoalRow>[] {
  const late = (g: GoalRow) => (goalWords(g, asOf).tone === 'warn' ? 0 : 1)
  const open = rows.filter((g) => g.remaining > 0)
  // A stable sort keeps the order they were made in, within each kind.
  const saving = open.filter((g) => g.goal.kind === 'save').sort((a, b) => late(a) - late(b))
  const paying = open.filter((g) => g.goal.kind === 'debt').sort((a, b) => late(a) - late(b))
  const done = rows.filter((g) => g.remaining <= 0).sort((a, b) => (b.reachedOn ?? '').localeCompare(a.reachedOn ?? ''))
  return [
    { id: 'saving' as const, label: 'Saving up', rows: saving, folded: false },
    { id: 'paying' as const, label: 'Paying off', rows: paying, folded: false },
    { id: 'done' as const, label: 'Finished', rows: done, folded: true },
  ].filter((g) => g.rows.length > 0)
}

/** The row shown when nothing (or something stale) is picked: the first one that needs attention. */
export function firstOf<T>(groups: PlanGroup<T>[]): T | undefined {
  return groups.find((g) => !g.folded)?.rows[0] ?? groups[0]?.rows[0]
}

/* ----------------------------------------------------------------- series */

export type BudgetStep = { key: string; label: string; from: IsoDate; to: IsoDate }

export type BudgetSeries = {
  granularity: 'day' | 'week'
  steps: BudgetStep[]
  /** Spent from the window's first day to the end of each step; null for steps still to come. */
  values: (number | null)[]
  /** What each step added, and how many purchases made it. */
  added: number[]
  counts: number[]
  /** An even pace from nothing to the limit across the window: where spending "should" be by each step. */
  even: number[]
  /**
   * Where the day-to-day pace leads: null before today's step, today's total at
   * it, then onwards to the window's end. Null when there's nothing to project
   * (not running, the last day, under three days in, or only regular payments).
   */
  projection: (number | null)[] | null
}

/** Windows longer than this are drawn a week at a time, so their date labels have room. */
const DAILY_UP_TO = 35

/**
 * A budget's window step by step for its pace chart: what's been spent so far,
 * an even pace to the limit to measure it against, and where it's heading.
 */
export function budgetSeries(row: BudgetRow): BudgetSeries {
  const { from, to } = row.window
  const n = row.windowDays
  const monthly = row.budget.period.kind === 'monthly'
  const granularity = n > DAILY_UP_TO ? 'week' : 'day'

  const steps: BudgetStep[] = []
  if (granularity === 'day') {
    for (let day = from; day <= to; day = addDays(day, 1)) {
      // A month reads by its day numbers; a stretch of dates can cross months, so it names them.
      steps.push({ key: day, label: monthly ? String(dayOfMonth(day)) : formatDay(day), from: day, to: day })
    }
  } else {
    let start = addDays(from, -weekday(from))
    while (start <= to) {
      const stepFrom = start < from ? from : start
      const end = addDays(start, 6)
      steps.push({ key: stepFrom, label: formatDay(stepFrom), from: stepFrom, to: end > to ? to : end })
      start = addDays(start, 7)
    }
  }

  const known = row.days.length
  const lastKnown = known > 0 ? addDays(from, known - 1) : null
  const values: (number | null)[] = []
  const added: number[] = []
  const counts: number[] = []
  let running = 0
  for (const step of steps) {
    let stepSpent = 0
    let stepCount = 0
    const first = daysBetween(from, step.from) - 1
    const last = daysBetween(from, step.to) - 1
    for (let i = first; i <= last && i < known; i++) {
      stepSpent += row.days[i]!.spent
      stepCount += row.days[i]!.count
    }
    running += stepSpent
    added.push(stepSpent)
    counts.push(stepCount)
    values.push(lastKnown !== null && step.from <= lastKnown ? running : null)
  }

  const even = steps.map((step) => roundCents((row.limit * daysBetween(from, step.to)) / n))

  let projection: (number | null)[] | null = null
  const variable = row.spent - row.fixed
  if (row.phase === 'active' && lastKnown !== null && known >= 3 && row.daysLeft > 0 && variable > 0) {
    const rate = variable / known
    // The step holding today: the last one with a value.
    let at = values.length - 1
    while (at > 0 && values[at] === null) at--
    projection = steps.map((step, i) => {
      if (i < at) return null
      if (i === at) return values[i] ?? null
      return row.spent + roundCents(rate * (daysBetween(lastKnown, step.to) - 1))
    })
  }

  return { granularity, steps, values, added, counts, even, projection }
}
