import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildDashboard, type DashboardInput } from './insights'
import type { Budget, Goal, Transaction } from './schema'

const makeTransaction = (id: string, date: string, amount: number, category: Transaction['category'], extra: Partial<Transaction> = {}): Transaction => ({
  id,
  date,
  merchant: id,
  description: '',
  category,
  amount,
  accountId: 'acc_cheque',
  ...extra,
})

const budgets: Budget[] = [
  { id: 'b_groceries', name: '', category: 'groceries', limit: 50_000, period: { kind: 'monthly' } },
  { id: 'b_dates', name: 'Date nights', category: null, limit: 20_000, period: { kind: 'monthly' } },
]
const goals: Goal[] = [
  { id: 'g_holiday', name: 'Holiday', kind: 'save', target: 100_000, startAmount: 10_000, createdAt: '2026-11-01' },
  { id: 'g_card', name: 'Card', kind: 'debt', target: 200_000, startAmount: 0, accountId: 'acc_card', createdAt: '2026-11-01' },
]

function input(transactions: Transaction[]): DashboardInput {
  return {
    period: 'this-month',
    asOf: '2026-11-20',
    historyFrom: '2025-01-01',
    transactions,
    budgets,
    goals,
    overrides: {},
    accounts: [],
  }
}

describe('buildDashboard', () => {
  const dashboard = buildDashboard(
    input([
      makeTransaction('salary', '2026-11-01', 500_000, 'income'),
      makeTransaction('shop', '2026-11-05', -10_000, 'groceries'),
      makeTransaction('save', '2026-11-10', -20_000, 'savings', { goalId: 'g_holiday', source: 'manual' }),
      makeTransaction('pay-card', '2026-11-11', -30_000, 'debt', { goalId: 'g_card', source: 'manual' }),
      makeTransaction('dinner', '2026-11-12', -5_000, 'dining', { budgetId: 'b_dates' }),
      makeTransaction('card-new', '2026-11-15', -7_000, 'shopping', { accountId: 'acc_card' }),
      // Already in the "owed right now" figure when the goal was set up that day.
      makeTransaction('card-old', '2026-11-01', -9_999, 'shopping', { accountId: 'acc_card' }),
      // In the future relative to asOf: ignored.
      makeTransaction('later', '2026-11-25', -1_000, 'groceries'),
    ]),
  )

  it('leaves savings and debt moves out of spending and income', () => {
    assert.equal(dashboard.totals.spent.current, 10_000 + 5_000 + 7_000 + 9_999)
    assert.equal(dashboard.totals.income.current, 500_000)
  })

  it('counts purchases towards category budgets and assigned budgets', () => {
    const byId = Object.fromEntries(dashboard.budgets.rows.map((budget) => [budget.id, budget]))
    assert.equal(byId.b_groceries?.spent, 10_000)
    assert.equal(byId.b_groceries?.name, 'Groceries')
    assert.equal(byId.b_dates?.spent, 5_000)
  })

  it('moves savings and debt goals', () => {
    const byId = Object.fromEntries(dashboard.goals.map((goal) => [goal.goal.id, goal]))
    assert.equal(byId.g_holiday?.current, 30_000)
    assert.equal(byId.g_holiday?.progress, 0.3)
    // 2000 owed, 300 paid off, 70 new on the linked card (the same-day bank charge is excluded).
    assert.equal(byId.g_card?.current, 200_000 - 30_000 + 7_000)
  })

  it('compares with the same days last month', () => {
    assert.deepEqual(dashboard.window.previous, { from: '2026-10-01', to: '2026-10-20' })
  })
})

describe('spending over time', () => {
  const dashboard = buildDashboard(
    input([
      makeTransaction('rent', '2026-11-01', -800_000, 'home'),
      makeTransaction('shop', '2026-11-03', -10_000, 'groceries'),
      makeTransaction('save', '2026-11-04', -20_000, 'savings', { goalId: 'g_holiday', source: 'manual' }),
      makeTransaction('oct-rent', '2026-10-01', -800_000, 'home'),
      makeTransaction('oct-shop', '2026-10-20', -5_000, 'groceries'),
      makeTransaction('oct-late', '2026-10-31', -7_000, 'groceries'),
    ]),
  )
  const buckets = dashboard.series.buckets

  it('keeps a running total that ends at the headline figure, recurring payments included', () => {
    assert.equal(buckets.length, 30)
    assert.equal(buckets[0]?.total, 800_000)
    assert.equal(buckets[2]?.total, 810_000)
    assert.equal(buckets[19]?.total, dashboard.totals.spent.current)
    // 21 November is after asOf.
    assert.equal(buckets[20]?.total, null)
  })

  it('runs last month alongside, matching the comparison on the same day', () => {
    assert.equal(buckets[19]?.previous, dashboard.totals.spent.previous)
    // The days still to come show where last month went; 31 October has no partner.
    assert.equal(buckets[29]?.previous, 805_000)
  })
})

describe('recurring payments', () => {
  it('finds a monthly subscription and its price rise', () => {
    const months = ['06', '07', '08', '09', '10', '11']
    const netflix = months.map((month, i) => makeTransaction(`nf${month}`, `2026-${month}-07`, i < 3 ? -17_900 : -19_900, 'subscriptions', { merchant: 'Netflix' }))
    const dashboard = buildDashboard(input(netflix))
    const payment = dashboard.recurring.payments.find((candidate) => candidate.merchant === 'Netflix')
    assert.ok(payment)
    assert.equal(payment.amount, 19_900)
    assert.equal(payment.previousAmount, 17_900)
    assert.equal(payment.nextDate, '2026-12-07')
    assert.ok(dashboard.insights.some((insight) => insight.id === 'price-Netflix'))
  })
})

describe('date validation', () => {
  it('rejects impossible calendar dates', async () => {
    const { isoDateSchema } = await import('../dates')
    assert.equal(isoDateSchema.safeParse('2026-02-30').success, false)
    assert.equal(isoDateSchema.safeParse('2026-13-01').success, false)
    assert.equal(isoDateSchema.safeParse('2028-02-29').success, true)
  })
})

describe('budget schema', () => {
  it('accepts a category budget without a custom name, but not a nameless free budget', async () => {
    const { budgetSchema } = await import('./schema')
    const base = { id: 'b1', limit: 10_000, period: { kind: 'monthly' as const } }
    assert.equal(budgetSchema.safeParse({ ...base, name: '', category: 'groceries' }).success, true)
    assert.equal(budgetSchema.safeParse({ ...base, name: '', category: null }).success, false)
    assert.equal(
      budgetSchema.safeParse({ ...base, name: 'Trip', category: null, period: { kind: 'dates', from: '2026-12-31', to: '2026-12-01' } }).success,
      false,
    )
  })
})

describe('chart lines', () => {
  const base = [
    makeTransaction('salary', '2026-11-01', 500_000, 'income'),
    makeTransaction('shop', '2026-11-05', -10_000, 'groceries'),
    makeTransaction('save', '2026-11-10', -20_000, 'savings', { goalId: 'g_holiday', source: 'manual' }),
    makeTransaction('pay-card', '2026-11-11', -30_000, 'debt', { goalId: 'g_card', source: 'manual' }),
    makeTransaction('dinner', '2026-11-12', -5_000, 'dining', { budgetId: 'b_dates' }),
    makeTransaction('card-new', '2026-11-15', -7_000, 'shopping', { accountId: 'acc_card' }),
    makeTransaction('card-old', '2026-11-01', -9_999, 'shopping', { accountId: 'acc_card' }),
    makeTransaction('oct-shop', '2026-10-04', -4_000, 'groceries'),
    makeTransaction('oct-dinner', '2026-10-09', -6_000, 'dining'),
    makeTransaction('oct-salary', '2026-10-01', 480_000, 'income'),
  ]
  const dashboard = buildDashboard(input(base))
  const lines = dashboard.series.lines
  const lastValue = (values: (number | null)[] | undefined) => values?.filter((value) => value !== null).at(-1)

  it('draws all spending exactly as the series does', () => {
    assert.deepEqual(lines.spent?.values, dashboard.series.buckets.map((bucket) => bucket.total))
    assert.deepEqual(lines.spent?.previous, dashboard.series.buckets.map((bucket) => bucket.previous))
    assert.deepEqual(lines.spent?.steps?.slice(0, 20), dashboard.series.buckets.slice(0, 20).map((bucket) => bucket.spent))
    assert.deepEqual(lines.spent?.counts?.slice(0, 20), dashboard.series.buckets.slice(0, 20).map((bucket) => bucket.count))
    assert.equal(lines.spent?.start, 0)
  })

  it('adds groceries and eating out up as food, and keeps each category on its own', () => {
    assert.equal(lines.food?.values[3], 0)
    assert.equal(lines.food?.values[4], 10_000)
    assert.equal(lines.food?.values[11], 15_000)
    assert.equal(lines['cat:dining']?.values[11], 5_000)
    assert.equal(lines['cat:groceries']?.values[19], 10_000)
    // October, step for step: 40 on the 4th, 100 by the 9th.
    assert.equal(lines.food?.previous?.[3], 4_000)
    assert.equal(lines.food?.previous?.[8], 10_000)
    assert.equal(lines['cat:dining']?.previous?.[8], 6_000)
    assert.equal(lines.food?.values[20], null)
  })

  it('moves a recategorised purchase into food', () => {
    const moved = buildDashboard({ ...input(base), overrides: { 'card-new': 'groceries' } })
    assert.equal(lastValue(moved.series.lines.food?.values), 22_000)
    assert.equal(lastValue(moved.series.lines['cat:shopping']?.values), 9_999)
  })

  it('leaves categories with no spending in either period out', () => {
    assert.equal(lines['cat:travel'], undefined)
    assert.ok(lines['cat:shopping'])
  })

  it('counts money in and what’s left over, which dips below zero before payday', () => {
    assert.equal(lastValue(lines.in?.values), dashboard.totals.income.current)
    assert.equal(lastValue(lines.left?.values), dashboard.totals.income.current - dashboard.totals.spent.current)
    const late = buildDashboard(input([makeTransaction('rent', '2026-11-01', -800_000, 'home'), makeTransaction('pay', '2026-11-15', 900_000, 'income')]))
    assert.equal(late.series.lines.left?.values[0], -800_000)
    assert.equal(late.series.lines.left?.values[14], 100_000)
    assert.equal(late.series.lines.left?.steps?.[0], -800_000)
  })

  it('offers left over only when the period has money in', () => {
    const none = buildDashboard(input([makeTransaction('shop', '2026-11-05', -10_000, 'groceries'), makeTransaction('oct-pay', '2026-10-01', 400_000, 'income')]))
    assert.equal(none.series.lines.left, undefined)
    assert.ok(none.series.lines.in)
  })

  it('adds up what was paid towards debt, less any borrowing', () => {
    assert.equal(lines['paid-debt']?.values[9], 0)
    assert.equal(lines['paid-debt']?.values[10], 30_000)
    const borrowed = buildDashboard(input([...base, makeTransaction('borrow', '2026-11-16', 12_000, 'debt', { goalId: 'g_card', source: 'manual' })]))
    assert.equal(lastValue(borrowed.series.lines['paid-debt']?.values), 18_000)
    assert.equal(lines['paid-debt']?.counts, null)
  })

  it('adds up what went into savings goals', () => {
    assert.equal(lines['saved-in']?.values[8], 0)
    assert.equal(lines['saved-in']?.values[9], 20_000)
  })

  it('follows what’s still owed from the day the debt was set up', () => {
    const owed = lines.owed
    assert.ok(owed)
    assert.equal(owed.kind, 'balance')
    // Set up on the chart's first day: nothing was tracked the day before.
    assert.equal(owed.start, null)
    assert.deepEqual(owed.joins, [{ index: 0, name: 'Card' }])
    assert.equal(owed.since, '2026-11-01')
    assert.equal(owed.values[0], 200_000)
    assert.equal(owed.values[9], 200_000)
    assert.equal(owed.values[10], 170_000)
    assert.equal(owed.values[13], 170_000)
    // The linked card's purchase on the 15th; the bank charge on the day it was set up was already in.
    assert.equal(owed.values[14], 177_000)
    assert.equal(owed.values[20], null)
    const card = dashboard.goals.find((goal) => goal.goal.id === 'g_card')
    assert.equal(lastValue(owed.values), card?.current)
    assert.equal(owed.previous, null)
  })

  it('follows what’s in savings', () => {
    assert.equal(lines.saved?.values[8], 10_000)
    assert.equal(lines.saved?.values[9], 30_000)
    assert.equal(lastValue(lines.saved?.values), dashboard.goals.find((goal) => goal.goal.id === 'g_holiday')?.current)
  })

  it('starts a balance at the day before when the goal is older than the chart', () => {
    const older = buildDashboard({ ...input(base), goals: [{ ...goals[1]!, createdAt: '2026-10-15' }] })
    const owed = older.series.lines.owed
    assert.equal(owed?.start, 200_000)
    assert.deepEqual(owed?.joins, [])
    // A goal set up after a past period: offered, but with nothing to draw.
    const later = buildDashboard({ ...input(base), period: 'last-month', goals: [{ ...goals[1]!, createdAt: '2026-11-03' }] })
    assert.ok(later.series.lines.owed)
    assert.ok(later.series.lines.owed?.values.every((value) => value === null))
    assert.equal(later.series.lines.owed?.since, '2026-11-03')
  })

  it('has no goal lines without goals', () => {
    const none = buildDashboard({ ...input(base), goals: [] })
    assert.equal(none.series.lines.owed, undefined)
    assert.equal(none.series.lines.saved, undefined)
    assert.equal(none.series.lines['saved-in'], undefined)
    assert.ok(none.series.lines['paid-debt'])
  })

  it('leaves the comparison out when there’s no history to compare with', () => {
    const fresh = buildDashboard({ ...input(base), historyFrom: '2026-11-01' })
    for (const line of Object.values(fresh.series.lines)) assert.equal(line?.previous, null)
  })

  it('lines up with week and month steps, reading balances at each step’s end', () => {
    const history = [
      ...base,
      makeTransaction('sep-pay', '2026-09-20', -40_000, 'debt', { goalId: 'g_card', source: 'manual' }),
      makeTransaction('oct-food', '2026-10-03', -3_000, 'groceries'),
    ]
    const longer = { ...input(history), goals: [{ ...goals[1]!, createdAt: '2026-07-01' }] }
    for (const period of ['3m', '12m'] as const) {
      const view = buildDashboard({ ...longer, period })
      const { buckets, lines: viewLines } = view.series
      for (const line of Object.values(viewLines)) assert.equal(line?.values.length, buckets.length)
      const paid = buckets.findIndex((bucket) => bucket.from <= '2026-09-20' && bucket.to >= '2026-09-20')
      assert.ok(paid > 0)
      assert.equal(viewLines.owed?.values[paid], 160_000)
      assert.equal(viewLines.owed?.values[paid - 1], 200_000)
    }
  })
})

/* --------------------------------------------- budget and goal plan fields */

describe('budget rows for the plan', () => {
  const months = ['07', '08', '09', '10', '11']
  // Rent on the 1st of every month: a regular payment, so it's "fixed", never extrapolated.
  const rent = months.map((month) => makeTransaction(`rent-${month}`, `2026-${month}-01`, -800_000, 'home', { merchant: 'Landlord' }))
  const plan: Budget[] = [
    { id: 'b_groceries', name: '', category: 'groceries', limit: 50_000, period: { kind: 'monthly' } },
    { id: 'b_home', name: '', category: 'home', limit: 800_000, period: { kind: 'monthly' } },
    { id: 'b_dining', name: '', category: 'dining', limit: 10_000, period: { kind: 'monthly' } },
    { id: 'b_trip', name: 'Cape Town', category: 'travel', limit: 900_000, period: { kind: 'dates', from: '2026-11-10', to: '2026-12-09' } },
    { id: 'b_later', name: 'December', category: null, limit: 300_000, period: { kind: 'dates', from: '2026-12-01', to: '2026-12-31' } },
  ]
  const run = (asOf: string, extra: Transaction[] = []) =>
    buildDashboard({
      ...input([
        ...rent,
        makeTransaction('shop-1', '2026-11-03', -10_000, 'groceries', { merchant: 'Checkers' }),
        makeTransaction('shop-2', '2026-11-03', -4_000, 'groceries', { merchant: 'Woolworths' }),
        makeTransaction('shop-3', '2026-11-12', -6_000, 'groceries', { merchant: 'Checkers' }),
        makeTransaction('oct-shop', '2026-10-15', -41_000, 'groceries', { merchant: 'Checkers' }),
        makeTransaction('dinner', '2026-11-08', -12_000, 'dining'),
        makeTransaction('flight', '2026-11-11', -250_000, 'travel', { merchant: 'FlySafair' }),
        ...extra,
      ]),
      asOf,
      budgets: plan,
    })
  const dashboard = run('2026-11-20')
  const byId = Object.fromEntries(dashboard.budgets.rows.map((budget) => [budget.id, budget]))

  it('keeps a day for each day so far, adding up to what was spent', () => {
    const groceries = byId.b_groceries!
    assert.equal(groceries.days.length, 20)
    assert.equal(groceries.days.reduce((total, day) => total + day.spent, 0), groceries.spent)
    assert.deepEqual(groceries.days[2], { spent: 14_000, count: 2, fixed: 0 })
    assert.equal(groceries.windowDays, 30)
  })

  it('counts a dated window inclusively, and has no days before it starts', () => {
    assert.equal(byId.b_trip!.windowDays, 30)
    assert.equal(byId.b_trip!.days.length, 11)
    assert.equal(byId.b_later!.phase, 'upcoming')
    assert.deepEqual(byId.b_later!.days, [])
    assert.equal(byId.b_later!.perDay, null)
  })

  it('spreads what is left over the days to go, today included', () => {
    const groceries = byId.b_groceries!
    // R 300 left over 20–30 Nov: 11 days.
    assert.equal(groceries.remaining, 30_000)
    assert.equal(groceries.perDay, Math.floor(30_000 / 11))
    // Over: nothing to spread.
    assert.equal(byId.b_dining!.status, 'over')
    assert.equal(byId.b_dining!.perDay, null)
    // On the last day, all of it is for today.
    const last = run('2026-11-30').budgets.rows.find((budget) => budget.id === 'b_groceries')!
    assert.equal(last.daysLeft, 0)
    assert.equal(last.perDay, last.remaining)
  })

  it('tells regular payments apart, so rent paid in full is fine, not close to the limit', () => {
    const home = byId.b_home!
    assert.equal(home.spent, 800_000)
    assert.equal(home.fixed, 800_000)
    assert.equal(home.status, 'ok')
    assert.equal(byId.b_groceries!.fixed, 0)
  })

  it('names where most of it went, and what last month came to', () => {
    assert.deepEqual(byId.b_groceries!.topMerchants, [
      { merchant: 'Checkers', spent: 16_000 },
      { merchant: 'Woolworths', spent: 4_000 },
    ])
    assert.equal(byId.b_groceries!.lastMonth, 41_000)
    assert.equal(byId.b_home!.lastMonth, 800_000)
    assert.equal(byId.b_trip!.lastMonth, null)
  })

  it('leaves last month out when the device does not hold all of it', () => {
    const fresh = buildDashboard({ ...input([]), budgets: plan, historyFrom: '2026-10-10' })
    assert.equal(fresh.budgets.rows.find((budget) => budget.id === 'b_groceries')!.lastMonth, null)
  })
})

describe('goal pace', () => {
  const asOf = '2026-11-20'
  const holiday: Goal = { id: 'g_hol', name: 'Holiday', kind: 'save', target: 3_000_000, startAmount: 800_000, createdAt: '2026-08-01' }
  const goalsInput = (list: Goal[], transactions: Transaction[]) => ({ ...input(transactions), goals: list, budgets: [], asOf })

  it('averages the last three months and projects a date from it', () => {
    const deposits = ['09', '10', '11'].map((month) => makeTransaction(`dep-${month}`, `2026-${month}-01`, -250_000, 'savings', { goalId: 'g_hol', source: 'manual' as const }))
    const [row] = buildDashboard(goalsInput([holiday], deposits)).goals
    assert.ok(row)
    // R 7 500 over 21 Aug – 20 Nov (92 days), about R 2 482 a month.
    assert.equal(row.pace, Math.round((750_000 / 92) * 30.44))
    assert.ok(Math.abs(row.pace! - 250_000) < 5_000)
    const months = row.remaining / row.pace!
    assert.equal(row.projectedDate, addDaysForTest(asOf, Math.ceil(months * 30.44)))
    assert.equal(row.reachedOn, null)
    assert.equal(row.since, '2026-08-01')
  })

  it('has no pace for a goal younger than two weeks', () => {
    const young = { ...holiday, createdAt: '2026-11-10' }
    const [row] = buildDashboard(goalsInput([young], [makeTransaction('dep', '2026-11-12', -100_000, 'savings', { goalId: 'g_hol', source: 'manual' })])).goals
    assert.equal(row?.pace, null)
    assert.equal(row?.projectedDate, null)
  })

  it('counts a back-dated first move as the start of tracking', () => {
    const fresh = { ...holiday, createdAt: asOf }
    const deposits = ['09', '10', '11'].map((month) => makeTransaction(`dep-${month}`, `2026-${month}-01`, -250_000, 'savings', { goalId: 'g_hol', source: 'manual' as const }))
    const [row] = buildDashboard(goalsInput([fresh], deposits)).goals
    assert.equal(row?.since, '2026-09-01')
    // 1 Sep – 20 Nov is 81 days, shorter than three months.
    assert.equal(row?.pace, Math.round((750_000 / 81) * 30.44))
  })

  it('stands still with no movement, and has no date', () => {
    const [row] = buildDashboard(goalsInput([holiday], [])).goals
    assert.equal(row?.pace, 0)
    assert.equal(row?.projectedDate, null)
  })

  it('goes backwards when a linked card outspends the payments', () => {
    const card: Goal = { id: 'g_card', name: 'Card', kind: 'debt', target: 1_000_000, startAmount: 0, accountId: 'acc_card', createdAt: '2026-08-01' }
    const [row] = buildDashboard(
      goalsInput(
        [card],
        [
          makeTransaction('pay', '2026-10-01', -100_000, 'debt', { goalId: 'g_card', source: 'manual' }),
          makeTransaction('spree', '2026-10-05', -300_000, 'shopping', { accountId: 'acc_card' }),
        ],
      ),
    ).goals
    assert.ok(row!.pace! < 0)
    assert.equal(row?.projectedDate, null)
  })

  it('remembers the day a goal got there', () => {
    const small = { ...holiday, target: 1_000_000 }
    const [row] = buildDashboard(
      goalsInput(
        [small],
        [
          makeTransaction('dep-1', '2026-09-01', -100_000, 'savings', { goalId: 'g_hol', source: 'manual' }),
          makeTransaction('dep-2', '2026-10-01', -150_000, 'savings', { goalId: 'g_hol', source: 'manual' }),
          makeTransaction('dep-3', '2026-11-01', -50_000, 'savings', { goalId: 'g_hol', source: 'manual' }),
        ],
      ),
    ).goals
    assert.equal(row?.status, 'done')
    // R 8 000 + R 1 000 + R 1 500 crosses R 10 000 on 1 Oct.
    assert.equal(row?.reachedOn, '2026-10-01')
    assert.equal(row?.projectedDate, null)
    // Already there when it was set up.
    const [already] = buildDashboard(goalsInput([{ ...holiday, target: 500_000 }], [])).goals
    assert.equal(already?.reachedOn, '2026-08-01')
  })
})

function addDaysForTest(iso: string, days: number) {
  return new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10)
}
