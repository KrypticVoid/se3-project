import { addMonths } from '~/lib/dates'

/** A budget between dates runs a year at most; a monthly budget suits anything longer. */
export const BUDGET_MAX_DAYS = 366
export const BUDGET_START_BACK_MONTHS = 12
export const BUDGET_END_AHEAD_MONTHS = 24
/** A home loan's term. */
export const GOAL_DUE_AHEAD_YEARS = 40

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`

export const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase('en-ZA') === b.trim().toLocaleLowerCase('en-ZA')

export const budgetDateBounds = (today: string) => ({
  earliest: addMonths(today, -BUDGET_START_BACK_MONTHS),
  latest: addMonths(today, BUDGET_END_AHEAD_MONTHS),
})

export const latestGoalDate = (today: string) => addMonths(today, GOAL_DUE_AHEAD_YEARS * 12)
