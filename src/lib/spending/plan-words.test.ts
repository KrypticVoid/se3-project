import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { BudgetRow, Dashboard, GoalRow } from './insights'
import {
  budgetGroups,
  budgetSeries,
  budgetWords,
  firstOf,
  goalGroups,
  goalSentence,
  goalWords,
  planSentence,
  type Words,
} from './plan-words'
import type { Budget, Goal } from './schema'

/** Money is written with non-breaking spaces; the expected strings use plain ones. */
function plain(text: string): string
function plain(text: string | null): string | null
function plain(text: string | null) {
  return text === null ? null : text.replace(/[\u00a0\u202f]/g, ' ')
}

const monthly = (category: Budget['category'], limit: number, name = ''): Budget => ({ id: `b_${category ?? name}`, name, category, limit, period: { kind: 'monthly' } })

/** A November budget row on the 20th (10 days left after today), adjusted per test. */
function row(overrides: Partial<BudgetRow> & { budget?: Budget } = {}): BudgetRow {
  const budget = overrides.budget ?? monthly('groceries', 400_000)
  const limit = budget.limit
  const spent = overrides.spent ?? 200_000
  const base: BudgetRow = {
    id: budget.id,
    name: budget.name || 'Groceries',
    category: budget.category,
    budget,
    window: { from: '2026-11-01', to: '2026-11-30' },
    phase: 'active',
    periodLabel: 'Every month',
    limit,
    spent,
    projected: spent,
    ratio: spent / limit,
    remaining: limit - spent,
    daysLeft: 10,
    status: 'ok',
    days: Array.from({ length: 20 }, (_, i) => ({ spent: i === 2 ? spent : 0, count: i === 2 ? 1 : 0, fixed: 0 })),
    windowDays: 30,
    perDay: Math.floor((limit - spent) / 11),
    fixed: 0,
    topMerchants: [],
    lastMonth: null,
  }
  return { ...base, ...overrides, budget }
}

const allText = (words: Words) => `${words.word} ${words.hero} ${words.line}`

describe('budget words', () => {
  it('says what is left and spreads it over the days to go', () => {
    const words = budgetWords(row())
    assert.equal(plain(words.word), 'R 2 000 left')
    assert.equal(words.tone, 'quiet')
    // R 2 000 over 11 days is R 181,82: rounded down to R 181, so following it never goes over.
    assert.equal(plain(words.line), 'About R 181 a day for 11 days.')
  })

  it('says "for today" on the last day, never "for 0 days"', () => {
    const words = budgetWords(row({ daysLeft: 0, perDay: 200_000 }))
    assert.equal(words.line, 'That’s for today, the last day of November.')
    assert.doesNotMatch(allText(words), /0 days/)
    const trip = budgetWords(
      row({
        budget: { id: 'b_trip', name: 'Trip', category: 'travel', limit: 400_000, period: { kind: 'dates', from: '2026-11-10', to: '2026-11-20' } },
        window: { from: '2026-11-10', to: '2026-11-20' },
        daysLeft: 0,
      }),
    )
    assert.equal(trip.line, 'That’s for today, its last day.')
  })

  it('colours over and says when it starts afresh', () => {
    const words = budgetWords(row({ spent: 484_900, remaining: -84_900, status: 'over', perDay: null }))
    assert.equal(plain(words.word), 'R 849 over')
    assert.equal(words.hero, words.word)
    assert.equal(words.tone, 'over')
    assert.match(words.line, /starts afresh on 1 Dec/)
  })

  it('never says "R 0 over" for a few cents over', () => {
    const words = budgetWords(row({ spent: 400_030, remaining: -30, status: 'over', perDay: null }))
    assert.equal(words.word.replace(/[\u00a0\u202f]/g, ' '), 'R 0,30 over')
  })

  it('warns when the pace heads over, and says where to', () => {
    const words = budgetWords(row({ spent: 300_000, projected: 540_000, status: 'near' }))
    assert.equal(words.word, 'Heading over')
    assert.equal(words.tone, 'warn')
    assert.equal(plain(words.line), 'At this pace, about R 5 400 by 30 Nov.')
  })

  it('calls a nearly used budget tight', () => {
    const words = budgetWords(row({ spent: 386_400, status: 'near', perDay: 1_236 }))
    assert.equal(words.word, 'Tight')
    assert.equal(plain(words.hero), 'R 136 left')
  })

  it('treats regular payments only as paid for the month', () => {
    const budget = monthly('home', 1_170_000)
    const words = budgetWords(row({ budget, spent: 1_165_000, fixed: 1_165_000 }))
    assert.equal(words.word, 'Paid for the month')
    assert.equal(words.tone, 'quiet')
    assert.match(words.line, /regular payments went through/)
  })

  it('notices a budget nothing has touched', () => {
    const words = budgetWords(row({ spent: 0, perDay: Math.floor(400_000 / 11) }))
    assert.equal(words.word, 'Untouched')
    assert.match(words.line, /^Nothing spent yet/)
    assert.equal(budgetWords(row({ spent: 0, daysLeft: 0 })).line, 'Nothing spent yet, and today is the last day of November.')
  })

  it('says when a dated budget starts, and how a finished one ended', () => {
    const trip: Budget = { id: 'b_trip', name: 'Trip', category: 'travel', limit: 900_000, period: { kind: 'dates', from: '2026-12-01', to: '2026-12-10' } }
    const upcoming = budgetWords(row({ budget: trip, phase: 'upcoming', spent: 0, window: { from: '2026-12-01', to: '2026-12-10' }, windowDays: 10, days: [] }))
    assert.equal(upcoming.word, 'Starts 1 Dec')
    assert.equal(plain(upcoming.hero), 'R 9 000 to spend')
    assert.equal(plain(upcoming.line), '10 days from 1 Dec, about R 900 a day.')

    const under = budgetWords(row({ budget: trip, phase: 'ended', spent: 870_000, remaining: 30_000 }))
    assert.equal(plain(under.word), 'R 300 under')
    assert.equal(under.tone, 'quiet')
    const over = budgetWords(row({ budget: trip, phase: 'ended', spent: 1_020_000, remaining: -120_000, status: 'over' }))
    assert.equal(plain(over.word), 'R 1 200 over')
    assert.equal(over.tone, 'quiet')
  })
})

/* ------------------------------------------------------------- sentence */

function plan(rows: BudgetRow[], extra: Partial<Dashboard['budgets']> = {}, empty = false): Pick<Dashboard, 'budgets' | 'empty'> {
  const monthSpent = { groceries: 0, dining: 0, transport: 0, shopping: 0, home: 0, bills: 0, subscriptions: 0, health: 0, entertainment: 0, travel: 0, other: 0 }
  for (const budget of rows) if (budget.category) monthSpent[budget.category as keyof typeof monthSpent] += budget.spent
  return { empty, budgets: { month: '2026-11', day: 20, daysInMonth: 30, rows, monthSpent, suggestions: {}, ...extra } }
}

describe('plan sentence', () => {
  it('speaks calmly to a brand-new customer instead of showing R 0', () => {
    const sentence = planSentence(plan([], {}, true))
    assert.equal(sentence.text, 'Set a budget now, or wait until a few weeks of spending are in and ORORA will suggest some.')
  })

  it('says how much of the month has no budget yet', () => {
    const sentence = planSentence(plan([], { monthSpent: { ...plan([]).budgets.monthSpent, shopping: 5_384_900 } }))
    assert.equal(plain(sentence.text), 'None of November’s R 53 849 has a budget yet.')
  })

  it('adds up what is left and spreads it over the days to go', () => {
    const sentence = planSentence(plan([row(), row({ budget: monthly('dining', 100_000), spent: 20_000, remaining: 80_000 })]))
    // R 2 800 over 11 days is R 254,55: rounded down to R 254, never up.
    assert.equal(plain(sentence.text), 'R 2 800 left across your budgets, about R 254 a day for 11 days.')
    assert.equal(sentence.note, null)
  })

  it('says "for today" on the last day', () => {
    const sentence = planSentence(plan([row({ daysLeft: 0 })], { day: 30 }))
    assert.equal(plain(sentence.text), 'R 2 000 left across your budgets for today, the last day of November.')
  })

  it('leaves budgets without a category out of the totals, so nothing counts twice', () => {
    const dates = row({ budget: monthly(null, 150_000, 'Date nights'), name: 'Date nights', spent: 50_000, remaining: 100_000 })
    const sentence = planSentence(plan([row(), dates]))
    assert.match(plain(sentence.text), /^R 2 000 left/)
  })

  it('names the budgets that went over the most', () => {
    const over = (category: Budget['category'], name: string, spent: number) =>
      row({ budget: monthly(category, 100_000), name, spent, remaining: 100_000 - spent, status: 'over' })
    const sentence = planSentence(plan([over('shopping', 'Shopping', 1_100_000), over('transport', 'Transport', 400_000), over('other', 'Other', 110_000)]))
    assert.equal(plain(sentence.text), 'R 13 100 over across your budgets. Shopping and Transport went over the most.')
  })

  it('mentions a budget that is over when the total is still fine', () => {
    const sentence = planSentence(plan([row(), row({ budget: monthly('dining', 10_000), name: 'Eating out', spent: 12_000, remaining: -2_000, status: 'over' })]))
    assert.equal(plain(sentence.note), 'Eating out is R 20 over.')
  })

  it('never shows a percentage', () => {
    const cases = [
      planSentence(plan([row()])),
      planSentence(plan([row({ spent: 500_000, remaining: -100_000, status: 'over' })])),
      planSentence(plan([], {}, true)),
    ]
    for (const sentence of cases) assert.doesNotMatch(`${sentence.text} ${sentence.note ?? ''}`, /%/)
  })
})

/* ------------------------------------------------------------------ goals */

const asOf = '2026-11-20'
function goal(overrides: Omit<Partial<GoalRow>, 'goal'> & { goal?: Partial<Goal> } = {}): GoalRow {
  const holidayGoal: Goal = { id: 'g1', name: 'Holiday fund', kind: 'save', target: 3_000_000, startAmount: 800_000, createdAt: '2026-08-01', ...overrides.goal }
  const { goal: _goal, ...rest } = overrides
  return {
    goal: holidayGoal,
    current: 800_000,
    progress: 800_000 / 3_000_000,
    remaining: 2_200_000,
    thisMonth: 0,
    monthlyNeeded: null,
    status: 'open',
    lastActivity: null,
    since: holidayGoal.createdAt,
    pace: 250_000,
    projectedDate: '2027-08-10',
    reachedOn: null,
    interest: null,
    history: [],
    ...rest,
  }
}

describe('goal words', () => {
  it('is early when the pace beats the due date, and says by how much', () => {
    const words = goalWords(goal({ goal: { dueDate: '2027-10-31' } }), asOf)
    assert.equal(words.word, 'Early')
    assert.equal(plain(words.hero), 'R 22 000 to go')
    assert.equal(plain(words.line), 'About R 2 500 a month lately, ready around Aug 2027, 2 months before Oct.')
  })

  it('is late at this pace, and says what making the date takes', () => {
    const words = goalWords(goal({ goal: { dueDate: '2027-02-28' }, monthlyNeeded: 770_000 }), asOf)
    assert.equal(words.word, 'Late at this pace')
    assert.equal(words.tone, 'warn')
    assert.match(plain(words.line), /Making Feb 2027 takes about R 7 700 a month\.$/)
  })

  it('gives a month to expect when there is no due date', () => {
    const words = goalWords(goal(), asOf)
    assert.equal(words.word, 'Around Aug 2027')
    assert.equal(words.tone, 'quiet')
  })

  it('is on time when it lands in the due month', () => {
    assert.equal(goalWords(goal({ goal: { dueDate: '2027-08-31' } }), asOf).word, 'On time')
  })

  it('is not moving without progress, and just started without history', () => {
    assert.equal(goalWords(goal({ pace: 0, projectedDate: null }), asOf).word, 'Not moving yet')
    assert.equal(goalWords(goal({ pace: null, projectedDate: null }), asOf).word, 'Just started')
  })

  it('says reached or paid off, with the day', () => {
    const reached = goalWords(goal({ remaining: 0, current: 3_000_000, reachedOn: '2026-10-01', projectedDate: null }), asOf)
    assert.equal(reached.word, 'Reached')
    assert.equal(reached.line, 'Reached on 1 Oct 2026.')
    const paid = goalWords(goal({ goal: { kind: 'debt', startAmount: 0 }, remaining: 0, current: 0, reachedOn: '2026-11-02' }), asOf)
    assert.equal(paid.word, 'Paid off')
    assert.equal(paid.hero, 'Paid off')
  })

  it('talks about debt as owed and paid off', () => {
    const words = goalWords(goal({ goal: { kind: 'debt', target: 1_800_000, startAmount: 0 }, current: 1_400_000, remaining: 1_400_000 }), asOf)
    assert.equal(plain(words.hero), 'R 14 000 still owed')
    assert.match(words.line, /paid off around Aug 2027/)
  })

  it('is past its date once the date has gone', () => {
    const words = goalWords(goal({ goal: { dueDate: '2026-10-31' } }), asOf)
    assert.equal(words.word, 'Past its date')
    assert.equal(words.tone, 'warn')
  })

  it('sums up the goals and points at the late one', () => {
    const sentence = goalSentence(
      [
        goal(),
        goal({ goal: { id: 'g2', name: 'New laptop', dueDate: '2027-02-28' }, remaining: 2_300_000, monthlyNeeded: 770_000 }),
        goal({ goal: { id: 'g3', name: 'Card', kind: 'debt', target: 1_800_000, startAmount: 0 }, current: 1_400_000, remaining: 1_400_000 }),
      ],
      asOf,
    )
    assert.equal(plain(sentence.text), 'R 45 000 still to save across 2 goals, and R 14 000 still owed on Card.')
    assert.equal(sentence.note, 'New laptop is running late at this pace.')
    assert.equal(goalSentence([], asOf).text, 'Save up for something, or track a debt as you pay it off.')
  })

  it('never shows a percentage', () => {
    const cases = [goal(), goal({ pace: 0 }), goal({ remaining: 0, reachedOn: '2026-10-01' }), goal({ goal: { dueDate: '2027-01-31' }, monthlyNeeded: 1_100_000 })]
    for (const example of cases) assert.doesNotMatch(allText(goalWords(example, asOf)), /%/)
  })
})

/* ----------------------------------------------------------------- groups */

describe('groups', () => {
  it('puts what needs a look first, folds what is finished, and picks the first that matters', () => {
    const over = row({ budget: monthly('shopping', 100_000), name: 'Shopping', spent: 150_000, remaining: -50_000, status: 'over' })
    const tight = row({ budget: monthly('dining', 100_000), name: 'Eating out', spent: 95_000, remaining: 5_000, status: 'near', ratio: 0.95 })
    const fine = row()
    const trip = row({
      budget: { id: 'b_trip', name: 'Trip', category: 'travel', limit: 900_000, period: { kind: 'dates', from: '2026-12-01', to: '2026-12-10' } },
      phase: 'upcoming',
    })
    const ended = row({
      budget: { id: 'b_old', name: 'Old trip', category: 'travel', limit: 900_000, period: { kind: 'dates', from: '2026-10-01', to: '2026-10-10' } },
      phase: 'ended',
    })
    const groups = budgetGroups([fine, trip, ended, tight, over])
    assert.deepEqual(
      groups.map((group) => [group.label, group.rows.map((budget) => budget.id), group.folded]),
      [
        ['Needs a look', ['b_shopping', 'b_dining'], false],
        ['On track', ['b_groceries'], false],
        ['Trips and one-offs', ['b_trip'], false],
        ['Finished', ['b_old'], true],
      ],
    )
    assert.equal(firstOf(groups)?.id, 'b_shopping')
    assert.equal(firstOf(budgetGroups([ended]))?.id, 'b_old')
    assert.equal(firstOf(budgetGroups([])), undefined)
  })

  it('groups goals by kind, late ones first, reached ones folded', () => {
    const groups = goalGroups(
      [
        goal(),
        goal({ goal: { id: 'g_late', name: 'Laptop', dueDate: '2027-01-31' }, monthlyNeeded: 1_100_000 }),
        goal({ goal: { id: 'g_card', name: 'Card', kind: 'debt' } }),
        goal({ goal: { id: 'g_done', name: 'Phone' }, remaining: 0, reachedOn: '2026-10-01' }),
      ],
      asOf,
    )
    assert.deepEqual(
      groups.map((group) => [group.label, group.rows.map((goalRow) => goalRow.goal.id)]),
      [
        ['Saving up', ['g_late', 'g1']],
        ['Paying off', ['g_card']],
        ['Finished', ['g_done']],
      ],
    )
  })
})

/* ----------------------------------------------------------------- series */

describe('budget series', () => {
  it('has a day for each day of a month, with an even pace up to the limit', () => {
    const series = budgetSeries(row())
    assert.equal(series.granularity, 'day')
    assert.equal(series.steps.length, 30)
    assert.equal(series.steps[0]?.label, '1')
    assert.equal(series.even.at(-1), 400_000)
    assert.equal(series.even[0], Math.round(400_000 / 30))
    assert.equal(series.values[1], 0)
    assert.equal(series.values[2], 200_000)
    assert.equal(series.values[19], 200_000)
    assert.equal(series.values[20], null)
    assert.equal(series.added[2], 200_000)
    assert.equal(series.counts[2], 1)
  })

  it('counts regular payments on their day and spreads only the rest, so paid rent sits on the line', () => {
    const budget = monthly('home', 1_170_000)
    const days = Array.from({ length: 1 }, () => ({ spent: 1_165_000, count: 1, fixed: 1_165_000 }))
    const series = budgetSeries(row({ budget, spent: 1_165_000, fixed: 1_165_000, days, daysLeft: 29 }))
    // Day 1: the rent, plus a thirtieth of the R 50 left over.
    assert.equal(series.even[0], 1_165_000 + Math.round(5_000 / 30))
    assert.equal(series.values[0], 1_165_000)
    assert.ok(series.values[0]! <= series.even[0]!, 'on track, not far above the line')
    assert.equal(series.even.at(-1), 1_170_000)
  })

  it('projects the day-to-day pace from today to the end, joining the line', () => {
    const series = budgetSeries(row({ fixed: 0 }))
    assert.ok(series.projection)
    assert.equal(series.projection[18], null)
    assert.equal(series.projection[19], 200_000)
    // R 2 000 over 20 days is R 100 a day, for 10 more days.
    assert.equal(series.projection[29], 200_000 + 100_000)
    // Only regular payments: nothing to extrapolate. The last day: nothing left to project.
    assert.equal(budgetSeries(row({ fixed: 200_000 })).projection, null)
    assert.equal(budgetSeries(row({ daysLeft: 0 })).projection, null)
  })

  it('goes week by week for a long stretch of dates, labelled with dates', () => {
    const budget: Budget = { id: 'b_long', name: 'Summer', category: 'travel', limit: 2_000_000, period: { kind: 'dates', from: '2026-11-04', to: '2027-01-31' } }
    const days = Array.from({ length: 17 }, () => ({ spent: 10_000, count: 1, fixed: 0 }))
    const series = budgetSeries(row({ budget, window: { from: '2026-11-04', to: '2027-01-31' }, windowDays: 89, days, spent: 170_000, daysLeft: 72 }))
    assert.equal(series.granularity, 'week')
    // Wed 4 Nov starts a clipped first week; Mondays after that.
    assert.equal(series.steps[0]?.from, '2026-11-04')
    assert.equal(series.steps[0]?.to, '2026-11-08')
    assert.equal(series.steps[1]?.from, '2026-11-09')
    assert.equal(series.steps.at(-1)?.to, '2027-01-31')
    assert.equal(series.values[0], 50_000)
    // 20 Nov sits in the week of 16 Nov: counted up to today, then nothing.
    assert.equal(series.values[2], 170_000)
    assert.equal(series.values[3], null)
    assert.equal(series.even.at(-1), 2_000_000)
  })
})
