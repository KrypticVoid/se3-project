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
import * as messages from '~/paraglide/messages.js'
import type { BudgetRow, Dashboard, GoalRow } from './insights'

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
/** Whole sentences, one after another. */
const sentences = (...parts: (string | null)[]) => parts.filter(Boolean).join(' ')

/** "Groceries", "Groceries and Transport", "Groceries, Transport and 2 more". */
export function listNames(names: string[]) {
  const [first = '', second = ''] = names
  if (names.length <= 1) return first
  if (names.length === 2) return messages.plan_list_two({ first, second })
  return messages.plan_list_more({ first, second, count: names.length - 2 })
}

/* ---------------------------------------------------------------- budgets */

/** "About R 100 a day for 9 days." — or, on the window's last day, that what's left is for today. */
function perDayLine(row: BudgetRow) {
  const days = row.daysLeft + 1
  if (days <= 1) {
    return row.budget.period.kind === 'monthly'
      ? messages.plan_budget_line_today_month_end({ month: formatMonthName(monthKey(row.window.to)) })
      : messages.plan_budget_line_today_last_day()
  }
  return messages.plan_budget_line_per_day({ amount: perDay(row.perDay ?? 0), count: days })
}

/** "R 4 764,32 of R 4 900,00 spent.": to the cent, like a bank. */
export const budgetAmounts = (row: BudgetRow) => messages.plan_budget_amounts({ spent: formatMoney(row.spent), limit: formatMoney(row.limit) })

/** First match wins: not started, over, ended, heading over, tight, regular only, untouched, fine. */
export function budgetWords(row: BudgetRow): Words {
  const left = messages.plan_budget_left({ amount: money(Math.max(0, row.remaining)) })
  const monthly = row.budget.period.kind === 'monthly'

  if (row.phase === 'upcoming') {
    const each = row.limit / Math.max(1, row.windowDays)
    const from = formatDay(row.window.from)
    return {
      word: messages.plan_budget_word_starts({ date: from }),
      tone: 'quiet',
      hero: messages.plan_budget_hero_to_spend({ amount: money(row.limit) }),
      line:
        row.windowDays > 1
          ? messages.plan_budget_line_upcoming({ count: row.windowDays, date: from, amount: perDay(each) })
          : messages.plan_budget_line_upcoming_one_day({ date: from }),
    }
  }

  if (row.phase === 'ended') {
    const difference = money(Math.abs(row.remaining))
    const verdict =
      row.remaining > 0
        ? messages.plan_budget_under({ amount: difference })
        : row.remaining < 0
          ? messages.plan_budget_over({ amount: difference })
          : messages.plan_budget_on_budget()
    return { word: verdict, tone: 'quiet', hero: verdict, line: messages.plan_budget_line_ended({ date: formatDayYear(row.window.to) }) }
  }

  if (row.status === 'over') {
    const over = messages.plan_budget_over({ amount: money(row.spent - row.limit) })
    return {
      word: over,
      tone: 'over',
      hero: over,
      // Where it goes from here, calmly: a fresh month, or how long the stretch still runs.
      line: monthly
        ? messages.plan_budget_line_afresh({ date: formatDay(addDays(row.window.to, 1)) })
        : row.daysLeft > 0
          ? messages.plan_budget_line_runs_until({ date: formatDay(row.window.to) })
          : messages.plan_budget_line_today_last(),
    }
  }

  if (row.status === 'near' && row.projected > row.limit) {
    return {
      word: messages.plan_budget_word_heading_over(),
      tone: 'warn',
      hero: left,
      line: messages.plan_budget_line_heading_over({ amount: money(row.projected), date: formatDay(row.window.to) }),
    }
  }

  if (row.status === 'near') {
    return { word: messages.plan_budget_word_tight(), tone: 'warn', hero: left, line: perDayLine(row) }
  }

  // Only regular payments so far (rent, a subscription): nothing more is likely this month.
  if (monthly && row.spent > 0 && row.fixed === row.spent) {
    return {
      word: messages.plan_budget_paid_for_month(),
      tone: 'quiet',
      hero: messages.plan_budget_paid_for_month(),
      line: messages.plan_budget_line_paid({ amount: money(row.fixed) }),
    }
  }

  if (row.spent === 0) {
    const days = row.daysLeft + 1
    return {
      word: messages.plan_budget_word_untouched(),
      tone: 'quiet',
      hero: left,
      line:
        days > 1
          ? messages.plan_budget_line_untouched({ amount: perDay(row.perDay ?? 0), count: days })
          : monthly
            ? messages.plan_budget_line_untouched_month_end({ month: formatMonthName(monthKey(row.window.to)) })
            : messages.plan_budget_line_untouched_last_day(),
    }
  }

  return { word: left, tone: 'quiet', hero: left, line: perDayLine(row) }
}

/** "November, 11 days left". Days left include today, as the per-day amount does, so the two agree. */
export function budgetPeriod(row: BudgetRow) {
  const from = formatDay(row.window.from)
  const to = formatDayYear(row.window.to)
  if (row.phase !== 'active') return messages.plan_budget_period_dates({ from, to })
  const count = row.daysLeft + 1
  if (row.budget.period.kind === 'monthly') {
    const month = formatMonthName(monthKey(row.window.from))
    return row.daysLeft === 0 ? messages.plan_budget_period_month_last_day({ month }) : messages.plan_budget_period_month_days_left({ month, count })
  }
  return row.daysLeft === 0 ? messages.plan_budget_period_dates_last_day({ from, to }) : messages.plan_budget_period_dates_days_left({ from, to, count })
}

/** "Mostly at Takealot and Woolworths". */
export function budgetPlaces(row: BudgetRow) {
  return row.topMerchants.length ? messages.plan_budget_places({ names: listNames(row.topMerchants.map((top) => top.merchant)) }) : null
}

/** The month's budgets as one sentence, with at most one quieter line under it. */
export type Sentence = { text: string; note: string | null }

// Monthly category budgets only: an uncategorised budget's purchases are already in one.
export function planSentence(dashboard: Pick<Dashboard, 'budgets' | 'empty'>): Sentence {
  const budgets = dashboard.budgets
  const month = formatMonthName(budgets.month)
  const monthTotal = Object.values(budgets.monthSpent).reduce((total, amount) => total + amount, 0)

  if (dashboard.empty && budgets.rows.length === 0) {
    return { text: messages.plan_budgets_verdict_empty(), note: null }
  }

  const active = budgets.rows.filter((budget) => budget.phase === 'active')
  const seen = new Set<string>()
  const counted = active.filter((budget) => {
    if (budget.budget.period.kind !== 'monthly' || budget.category === null || seen.has(budget.category)) return false
    seen.add(budget.category)
    return true
  })

  if (counted.length === 0) {
    if (budgets.rows.length === 0) {
      return monthTotal > 0
        ? { text: messages.plan_budgets_verdict_none_set({ month, amount: money(monthTotal) }), note: null }
        : { text: messages.plan_budgets_verdict_nothing_spent({ month }), note: null }
    }
    // Only budgets outside the monthly categories (a trip, Date nights): say how they're doing instead.
    const over = active.filter((budget) => budget.status === 'over')
    const heading = active.filter((budget) => budget.status === 'near')
    if (over.length) return { text: messages.plan_budgets_verdict_others_over({ count: over.length, names: listNames(over.map((budget) => budget.name)) }), note: null }
    if (heading.length) {
      return { text: messages.plan_budgets_verdict_others_close({ count: heading.length, names: listNames(heading.map((budget) => budget.name)) }), note: null }
    }
    return { text: active.length ? messages.plan_budgets_verdict_on_track() : messages.plan_budgets_verdict_none_running(), note: null }
  }

  const limit = counted.reduce((total, budget) => total + budget.limit, 0)
  const spent = counted.reduce((total, budget) => total + budget.spent, 0)
  const over = counted.filter((budget) => budget.status === 'over').sort((a, b) => b.spent - b.limit - (a.spent - a.limit))

  if (spent > limit) {
    const amount = money(spent - limit)
    const [first = '', second = ''] = over.map((budget) => budget.name)
    const text =
      over.length === 0
        ? messages.plan_budgets_verdict_over({ amount })
        : over.length === 1
          ? messages.plan_budgets_verdict_over_one({ amount, name: first })
          : over.length === 2
            ? messages.plan_budgets_verdict_over_two({ amount, first, second })
            : messages.plan_budgets_verdict_over_most({ amount, first, second })
    return { text, note: null }
  }

  const left = money(limit - spent)
  const daysLeft = budgets.daysInMonth - budgets.day
  const text =
    daysLeft === 0
      ? messages.plan_budgets_verdict_left_today({ amount: left, month })
      : messages.plan_budgets_verdict_left({ amount: left, perDay: perDay((limit - spent) / (daysLeft + 1)), count: daysLeft + 1 })

  // One quieter line: what's already over, else what's heading that way, else spending with no budget.
  const allOver = active.filter((budget) => budget.status === 'over')
  const heading = active.filter((budget) => budget.status === 'near' && budget.projected > budget.limit)
  const covered = new Set<string>(counted.flatMap((budget) => budget.category ?? []))
  const unbudgeted = Object.entries(budgets.monthSpent)
    .filter(([category]) => !covered.has(category))
    .reduce((total, [, amount]) => total + amount, 0)
  const [onlyOver] = allOver
  const note = allOver.length
    ? onlyOver && allOver.length === 1
      ? messages.plan_budgets_note_one_over({ name: onlyOver.name, amount: money(onlyOver.spent - onlyOver.limit) })
      : messages.plan_budgets_note_many_over({ names: listNames(allOver.map((budget) => budget.name)) })
    : heading.length
      ? messages.plan_budgets_note_heading_over({ names: listNames(heading.map((budget) => budget.name)) })
      : unbudgeted > 0
        ? messages.plan_budgets_note_unbudgeted({ amount: money(unbudgeted), month })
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
  if (row.remaining <= 0) return saving ? messages.plan_goal_hero_saved({ amount: money(row.current) }) : messages.plan_goal_hero_paid_off()
  return saving ? messages.plan_goal_hero_to_go({ amount: money(row.remaining) }) : messages.plan_goal_hero_owed({ amount: money(row.current) })
}

/** "R 8 000,00 of R 30 000,00 saved.": to the cent, like a bank. */
export function goalAmounts(row: GoalRow) {
  const target = formatMoney(row.goal.target)
  return row.goal.kind === 'save'
    ? messages.plan_goal_amounts_saved({ amount: formatMoney(row.current), target })
    : messages.plan_goal_amounts_paid_off({ amount: formatMoney(Math.max(0, row.goal.target - row.current)), target })
}

/** Reached, early, on time, late at this pace, past its date, just started or not moving. */
export function goalWords(row: GoalRow, asOf: IsoDate): Words {
  const { goal } = row
  const saving = goal.kind === 'save'
  const hero = goalHero(row)

  if (row.remaining <= 0) {
    const on = row.reachedOn ? formatDayYear(row.reachedOn) : null
    return {
      word: saving ? messages.plan_goal_word_reached() : messages.plan_goal_word_paid_off(),
      tone: 'quiet',
      hero,
      line: on ? (saving ? messages.plan_goal_line_reached_on({ date: on }) : messages.plan_goal_line_paid_off_on({ date: on })) : messages.plan_goal_line_done(),
    }
  }

  const due = goal.dueDate ?? null
  const needs = due && row.monthlyNeeded !== null ? messages.plan_goal_line_needs({ date: monthBeside(due, asOf), amount: money(row.monthlyNeeded) }) : null
  /** "About R 2 000 a month lately, ready around Mar 2027." */
  const around = (pace: number, date: IsoDate) => {
    const inputs = { pace: money(pace), date: monthYear(date) }
    return saving ? messages.plan_goal_line_around_save(inputs) : messages.plan_goal_line_around_debt(inputs)
  }
  const projected = row.projectedDate

  if (due && asOf > due) {
    const lately = projected && row.pace !== null && row.pace > 0 ? around(row.pace, projected) : null
    return { word: messages.plan_goal_word_past_due(), tone: 'warn', hero, line: sentences(messages.plan_goal_line_was_due({ date: monthYear(due) }), lately) }
  }

  if (row.pace === null) {
    return { word: messages.plan_goal_word_just_started(), tone: 'quiet', hero, line: needs ?? messages.plan_goal_line_just_started() }
  }

  if (row.pace <= 0) {
    const still =
      row.pace < 0
        ? saving
          ? messages.plan_goal_line_save_fell()
          : messages.plan_goal_line_debt_grew()
        : saving
          ? messages.plan_goal_line_save_idle()
          : messages.plan_goal_line_debt_idle()
    return { word: messages.plan_goal_word_not_moving(), tone: 'quiet', hero, line: sentences(still, needs) }
  }

  if (!projected) {
    // Moving, but more than ten years out at this pace.
    const away = messages.plan_goal_line_years_away({ pace: money(row.pace) })
    return due
      ? { word: messages.plan_goal_word_late(), tone: 'warn', hero, line: sentences(away, needs) }
      : { word: messages.plan_goal_word_years_away(), tone: 'quiet', hero, line: away }
  }

  if (!due) {
    return { word: messages.plan_goal_word_around({ date: monthYear(projected) }), tone: 'quiet', hero, line: around(row.pace, projected) }
  }

  const ahead = monthsApart(projected, due)
  const ready = { pace: money(row.pace), date: monthYear(projected) }
  if (projected <= due && ahead >= 1) {
    const inputs = { ...ready, count: ahead, due: monthBeside(due, projected) }
    const line = saving ? messages.plan_goal_line_early_save(inputs) : messages.plan_goal_line_early_debt(inputs)
    return { word: messages.plan_goal_word_early(), tone: 'quiet', hero, line }
  }
  if (projected <= due || ahead === 0) {
    const line = saving ? messages.plan_goal_line_on_time_save(ready) : messages.plan_goal_line_on_time_debt(ready)
    return { word: messages.plan_goal_word_on_time(), tone: 'quiet', hero, line }
  }
  return { word: messages.plan_goal_word_late(), tone: 'warn', hero, line: sentences(around(row.pace, projected), needs) }
}

/** The goals tab's verdict: what's still to save and still owed, and which goal runs late. */
export function goalSentence(goals: GoalRow[], asOf: IsoDate): Sentence {
  if (goals.length === 0) return { text: messages.plan_goals_verdict_empty(), note: null }
  const open = goals.filter((goal) => goal.remaining > 0)
  if (open.length === 0) return { text: messages.plan_goals_verdict_all_reached(), note: null }

  const saving = open.filter((goal) => goal.goal.kind === 'save')
  const owing = open.filter((goal) => goal.goal.kind === 'debt')
  const toSave = money(saving.reduce((total, goal) => total + goal.remaining, 0))
  const owed = money(owing.reduce((total, goal) => total + goal.current, 0))
  const [oneSave] = saving
  const [oneDebt] = owing
  const saveName = oneSave && saving.length === 1 ? oneSave.goal.name : null
  const debtName = oneDebt && owing.length === 1 ? oneDebt.goal.name : null
  let text: string
  if (saving.length && owing.length) {
    if (saveName !== null && debtName !== null) text = messages.plan_goals_verdict_both({ toSave, saveName, owed, debtName })
    else if (saveName !== null) text = messages.plan_goals_verdict_both_debts({ toSave, saveName, owed, debts: owing.length })
    else if (debtName !== null) text = messages.plan_goals_verdict_both_goals({ toSave, goals: saving.length, owed, debtName })
    else text = messages.plan_goals_verdict_both_counts({ toSave, goals: saving.length, owed, debts: owing.length })
  } else if (saving.length) {
    text =
      saveName !== null
        ? messages.plan_goals_verdict_save_one({ amount: toSave, name: saveName })
        : messages.plan_goals_verdict_save_many({ amount: toSave, count: saving.length })
  } else {
    text =
      debtName !== null
        ? messages.plan_goals_verdict_owe_one({ amount: owed, name: debtName })
        : messages.plan_goals_verdict_owe_many({ amount: owed, count: owing.length })
  }

  const late = open.filter((goal) => goalWords(goal, asOf).tone === 'warn').map((goal) => goal.goal.name)
  const early = open.filter((goal) => goalWords(goal, asOf).word === messages.plan_goal_word_early()).map((goal) => goal.goal.name)
  const note = late.length
    ? messages.plan_goals_note_late({ count: late.length, names: listNames(late) })
    : early.length
      ? messages.plan_goals_note_early({ count: early.length, names: listNames(early) })
      : null
  return { text, note }
}

/* ----------------------------------------------------------------- groups */

export type PlanGroup<T> = { id: 'look' | 'track' | 'dated' | 'saving' | 'paying' | 'done'; label: string; rows: T[]; folded: boolean }

const ATTENTION = { over: 0, near: 1, ok: 2 } as const

/** Needs a look (over, heading over, tight), then monthly on track, then dated ones, then finished. */
export function budgetGroups(rows: BudgetRow[]): PlanGroup<BudgetRow>[] {
  const active = rows.filter((budget) => budget.phase === 'active')
  const look = active
    .filter((budget) => budget.status !== 'ok')
    .sort((a, b) => ATTENTION[a.status] - ATTENTION[b.status] || (a.status === 'over' ? b.spent - b.limit - (a.spent - a.limit) : b.ratio - a.ratio))
  const track = active.filter((budget) => budget.status === 'ok' && budget.budget.period.kind === 'monthly').sort((a, b) => b.ratio - a.ratio)
  const dated = rows
    .filter((budget) => budget.budget.period.kind === 'dates' && budget.phase !== 'ended' && !(budget.phase === 'active' && budget.status !== 'ok'))
    .sort((a, b) => a.window.from.localeCompare(b.window.from))
  const done = rows.filter((budget) => budget.phase === 'ended').sort((a, b) => b.window.to.localeCompare(a.window.to))
  return [
    { id: 'look' as const, label: messages.plan_budgets_group_look(), rows: look, folded: false },
    { id: 'track' as const, label: messages.plan_budgets_group_track(), rows: track, folded: false },
    { id: 'dated' as const, label: messages.plan_budgets_group_dated(), rows: dated, folded: false },
    { id: 'done' as const, label: messages.plan_group_finished(), rows: done, folded: true },
  ].filter((group) => group.rows.length > 0)
}

/** Goals by kind, the ones running late first; reached ones folded away under Finished. */
export function goalGroups(rows: GoalRow[], asOf: IsoDate): PlanGroup<GoalRow>[] {
  const late = (goal: GoalRow) => (goalWords(goal, asOf).tone === 'warn' ? 0 : 1)
  const open = rows.filter((goal) => goal.remaining > 0)
  // A stable sort keeps the order they were made in, within each kind.
  const saving = open.filter((goal) => goal.goal.kind === 'save').sort((a, b) => late(a) - late(b))
  const paying = open.filter((goal) => goal.goal.kind === 'debt').sort((a, b) => late(a) - late(b))
  const done = rows.filter((goal) => goal.remaining <= 0).sort((a, b) => (b.reachedOn ?? '').localeCompare(a.reachedOn ?? ''))
  return [
    { id: 'saving' as const, label: messages.plan_goals_group_saving(), rows: saving, folded: false },
    { id: 'paying' as const, label: messages.plan_goals_group_paying(), rows: paying, folded: false },
    { id: 'done' as const, label: messages.plan_group_finished(), rows: done, folded: true },
  ].filter((group) => group.rows.length > 0)
}

/** The row shown when nothing (or something stale) is picked: the first one that needs attention. */
export function firstOf<T>(groups: PlanGroup<T>[]): T | undefined {
  return groups.find((group) => !group.folded)?.rows[0] ?? groups[0]?.rows[0]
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
  /** An even pace from nothing to the limit: where spending "should" be by each step. */
  even: number[]
  /** Null before today's step, today's total at it, then onwards; all null with nothing to project. */
  projection: (number | null)[] | null
}

/** Windows longer than this are drawn a week at a time, so their date labels have room. */
const DAILY_UP_TO = 35

/** A budget's window step by step, for its pace chart. */
export function budgetSeries(row: BudgetRow): BudgetSeries {
  const { from, to } = row.window
  const windowDays = row.windowDays
  const monthly = row.budget.period.kind === 'monthly'
  const granularity = windowDays > DAILY_UP_TO ? 'week' : 'day'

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
      const day = row.days[i]
      if (!day) continue
      stepSpent += day.spent
      stepCount += day.count
    }
    running += stepSpent
    added.push(stepSpent)
    counts.push(stepCount)
    values.push(lastKnown !== null && step.from <= lastKnown ? running : null)
  }

  // Regular payments stay on their day and only the rest spreads evenly, so rent on the 1st doesn't tower.
  let fixedSoFar = 0
  const fixedBy = steps.map((step) => {
    const first = daysBetween(from, step.from) - 1
    const last = daysBetween(from, step.to) - 1
    for (let i = first; i <= last && i < known; i++) fixedSoFar += row.days[i]?.fixed ?? 0
    return fixedSoFar
  })
  const spread = Math.max(0, row.limit - fixedSoFar)
  const even = steps.map((step, i) => roundCents((fixedBy[i] ?? 0) + (spread * daysBetween(from, step.to)) / windowDays))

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
