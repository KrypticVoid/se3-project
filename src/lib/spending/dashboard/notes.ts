import { formatDay, formatDayYear, isWeekend } from '~/lib/dates'
import { formatMoneyWhole, formatPercent } from '~/lib/money'
import * as messages from '~/paraglide/messages.js'
import { DISCRETIONARY_CATEGORIES, type SpendingCategory } from '../categories'
import { formatRate, monthsText, paymentToClear } from '../interest'
import type { Transaction } from '../schema'
import { label, spendOf, sum } from './shared'
import type { Dashboard, Insight } from './types'

// The "Worth knowing" notes: what changed, what to watch, and good news.

export function buildInsights(dashboard: Dashboard, spends: Transaction[]): Insight[] {
  const candidates: (Insight & { score: number })[] = []
  const sameDays = dashboard.period === 'this-month'
  const range = dashboard.window.previousLabel

  // Budget alerts: one insight per kind, so they don't crowd out everything else.
  const active = dashboard.budgets.rows.filter((budget) => budget.phase === 'active')
  const over = active.filter((budget) => budget.status === 'over').sort((a, b) => b.spent - b.limit - (a.spent - a.limit))
  const heading = active.filter((budget) => budget.status === 'near' && budget.projected > budget.limit)
  // Only ever given two or more names.
  const listOf = ([first = '', second = '', ...rest]: string[]) =>
    rest.length ? messages.overview_note_list_more({ first, second, count: rest.length }) : messages.overview_note_list_pair({ first, second })
  const [worst] = over
  if (worst && over.length === 1) {
    candidates.push({
      id: `budget-over-${worst.id}`,
      tone: 'warning',
      title: messages.overview_note_budget_over_title({ name: worst.name }),
      body: (worst.budget.period.kind === 'monthly' ? messages.overview_note_budget_over_month_body : messages.overview_note_budget_over_body)({
        spent: formatMoneyWhole(worst.spent),
        limit: formatMoneyWhole(worst.limit),
      }),
      category: worst.category ?? undefined,
      score: 100,
    })
  } else if (worst) {
    candidates.push({
      id: 'budget-over',
      tone: 'warning',
      title: messages.overview_note_budgets_over_title({ count: over.length }),
      body: messages.overview_note_budgets_over_body({
        list: listOf(over.map((budget) => messages.overview_note_budgets_over_item({ name: budget.name, amount: formatMoneyWhole(budget.spent - budget.limit) }))),
      }),
      category: worst.category ?? undefined,
      score: 100,
    })
  }
  const [next] = heading
  if (next) {
    candidates.push({
      id: 'budget-near',
      tone: 'warning',
      title:
        heading.length === 1
          ? messages.overview_note_budget_near_title({ name: next.name })
          : messages.overview_note_budgets_near_title({ count: heading.length }),
      body:
        heading.length === 1
          ? messages.overview_note_budget_near_body({
              projected: formatMoneyWhole(next.projected),
              date: formatDay(next.window.to),
              over: formatMoneyWhole(next.projected - next.limit),
              limit: formatMoneyWhole(next.limit),
            })
          : messages.overview_note_budgets_near_body({ list: listOf(heading.map((budget) => budget.name)) }),
      category: next.category ?? undefined,
      score: 90,
    })
  }

  for (const row of dashboard.goals) {
    const { goal } = row
    const saving = goal.kind === 'save'
    if (row.status === 'done') {
      candidates.push({
        id: `goal-done-${goal.id}`,
        tone: 'positive',
        title: saving ? messages.overview_note_goal_reached_title({ goal: goal.name }) : messages.overview_note_debt_paid_title({ goal: goal.name }),
        body: saving
          ? messages.overview_note_goal_reached_body({ saved: formatMoneyWhole(row.current), target: formatMoneyWhole(goal.target) })
          : messages.overview_note_debt_paid_body({ target: formatMoneyWhole(goal.target) }),
        score: 85,
      })
    } else if (row.status === 'behind' && row.monthlyNeeded && goal.dueDate) {
      candidates.push({
        id: `goal-behind-${goal.id}`,
        tone: 'warning',
        title: messages.overview_note_goal_behind_title({ goal: goal.name }),
        body: saving
          ? messages.overview_note_goal_behind_save_body({
              target: formatMoneyWhole(goal.target),
              date: formatDayYear(goal.dueDate),
              amount: formatMoneyWhole(row.monthlyNeeded),
            })
          : messages.overview_note_goal_behind_debt_body({ date: formatDayYear(goal.dueDate), amount: formatMoneyWhole(row.monthlyNeeded) }),
        score: 80,
      })
    } else if (row.thisMonth > 0) {
      candidates.push({
        id: `goal-progress-${goal.id}`,
        tone: 'positive',
        title: (saving ? messages.overview_note_goal_progress_save_title : messages.overview_note_goal_progress_debt_title)({
          amount: formatMoneyWhole(row.thisMonth),
          goal: goal.name,
        }),
        body: messages.overview_note_goal_progress_body({ percent: formatPercent(row.progress) }),
        score: 50,
      })
    }
  }

  // The debt costing the most in interest, and what paying a little more would save.
  const costly = dashboard.goals
    .flatMap((row) => (row.interest && row.remaining > 0 ? [{ row, interest: row.interest }] : []))
    .sort((a, b) => b.interest.perMonth - a.interest.perMonth)[0]
  if (costly && costly.interest.perMonth >= 1_000) {
    const { row, interest } = costly
    const change = interest.suggestion?.change
    candidates.push({
      id: `interest-${row.goal.id}`,
      tone: 'warning',
      title: messages.overview_note_interest_title({ debt: row.goal.name, amount: formatMoneyWhole(interest.perMonth) }),
      body:
        interest.suggestion && change?.monthsSooner && change.interestSaved
          ? messages.overview_note_interest_sooner_body({
              extra: formatMoneyWhole(interest.suggestion.extra),
              months: monthsText(change.monthsSooner),
              saved: formatMoneyWhole(change.interestSaved),
            })
          : interest.payment === null
            ? messages.overview_note_interest_unpaid_body({
                rate: formatRate(interest.rate),
                payment: formatMoneyWhole(paymentToClear(interest.owed, interest.rate, 12)),
              })
            : messages.overview_note_interest_body({ rate: formatRate(interest.rate), owed: formatMoneyWhole(interest.owed) }),
      score: 78,
    })
  }
  const tracked = new Set(dashboard.goals.flatMap((row) => (row.goal.kind === 'debt' && row.goal.accountId ? [row.goal.accountId] : [])))
  const untracked = dashboard.accounts.find((account) => account.kind === 'credit' && account.balance !== null && account.balance <= -50_000 && !tracked.has(account.id))
  if (untracked?.balance && !dashboard.goals.some((row) => row.interest)) {
    candidates.push({
      id: `credit-${untracked.id}`,
      tone: 'neutral',
      title: messages.overview_note_credit_title({ account: untracked.name, amount: formatMoneyWhole(-untracked.balance) }),
      body: messages.overview_note_credit_body(),
      score: 35,
    })
  }

  // Only about now, so only when the period runs to today.
  const safe = dashboard.period === 'this-month' ? dashboard.safeToSpend : null
  if (safe) {
    const date = formatDay(safe.until)
    const count = safe.bills.length
    const total = formatMoneyWhole(safe.billsTotal)
    const [account] = safe.accounts
    if (safe.safe < 0) {
      const short = formatMoneyWhole(-safe.safe)
      candidates.push({
        id: 'safe-short',
        tone: 'warning',
        title: account === undefined ? messages.overview_note_safe_short_any_title() : messages.overview_note_safe_short_title({ account }),
        body: safe.payday
          ? messages.overview_note_safe_short_payday_body({ count, date, total, short })
          : messages.overview_note_safe_short_month_end_body({ count, total, short }),
        score: 95,
      })
    } else {
      candidates.push({
        id: 'safe-to-spend',
        tone: 'neutral',
        title: (safe.payday ? messages.overview_note_safe_payday_title : messages.overview_note_safe_month_end_title)({ amount: formatMoneyWhole(safe.safe) }),
        body: safeBody(safe.payday !== null, count, { perDay: formatMoneyWhole(safe.perDay ?? 0), date, total }),
        score: 82,
      })
    }
  }

  const total = dashboard.totals.spent
  if (total.change !== null && total.previous !== null && Math.abs(total.change) >= 0.05) {
    const difference = Math.abs(total.current - total.previous)
    const up = total.change > 0
    candidates.push({
      id: 'total-change',
      tone: up ? 'warning' : 'positive',
      title: (up ? messages.overview_note_spending_up_title : messages.overview_note_spending_down_title)({
        percent: formatPercent(Math.abs(total.change)),
      }),
      body: spendingBody(up, sameDays, { amount: formatMoneyWhole(difference), range }),
      score: 60 + Math.min(30, Math.abs(total.change) * 100),
    })
  }

  const movers = dashboard.categories
    .filter((categoryRow) => categoryRow.previous !== null && categoryRow.previous > 0 && categoryRow.change !== null)
    .map((categoryRow) => ({ ...categoryRow, difference: categoryRow.spent - (categoryRow.previous ?? 0) }))
    .filter((categoryChange) => Math.abs(categoryChange.difference) >= 30_000 && Math.abs(categoryChange.change ?? 0) >= 0.15)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))
  const mover = movers[0]
  if (mover && mover.change !== null) {
    const up = mover.difference > 0
    const top = topMerchant(spends, mover.category)
    candidates.push({
      id: `mover-${mover.category}`,
      tone: up ? 'warning' : 'positive',
      title: (up ? messages.overview_note_category_up_title : messages.overview_note_category_down_title)({
        category: label(mover.category),
        percent: formatPercent(Math.abs(mover.change)),
      }),
      body: categoryBody(up, sameDays, { amount: formatMoneyWhole(Math.abs(mover.difference)), range }, top),
      category: mover.category,
      score: 70,
    })
  }

  for (const payment of dashboard.recurring.payments) {
    if (payment.previousAmount !== null && payment.amount > payment.previousAmount) {
      candidates.push({
        id: `price-${payment.merchant}`,
        tone: 'warning',
        title: messages.overview_note_price_title({ merchant: payment.merchant, amount: formatMoneyWhole(payment.amount) }),
        body: messages.overview_note_price_body({
          previous: formatMoneyWhole(payment.previousAmount),
          yearly: formatMoneyWhole((payment.amount - payment.previousAmount) * 12),
        }),
        category: payment.category,
        score: 75,
      })
    }
  }

  const subscriptions = dashboard.recurring.payments.filter((payment) => payment.kind === 'subscription')
  if (subscriptions.length >= 2) {
    const names = subscriptions.map((payment) => payment.merchant)
    const shown = names.slice(0, 3).join(', ')
    candidates.push({
      id: 'subscriptions',
      tone: 'neutral',
      title: messages.overview_note_subscriptions_title({
        count: subscriptions.length,
        total: formatMoneyWhole(sum(subscriptions.map((payment) => payment.amount))),
      }),
      body:
        names.length > 3
          ? messages.overview_note_subscriptions_more_body({ names: shown, count: names.length - 3 })
          : messages.overview_note_subscriptions_body({ names: shown }),
      category: 'subscriptions',
      score: 40,
    })
  }

  const cancelled = dashboard.recurring.cancelled[0]
  if (cancelled) {
    candidates.push({
      id: `cancelled-${cancelled.merchant}`,
      tone: 'positive',
      title: messages.overview_note_cancelled_title({ merchant: cancelled.merchant }),
      body: messages.overview_note_cancelled_body({ date: formatDay(cancelled.lastDate), amount: formatMoneyWhole(cancelled.amount) }),
      category: 'subscriptions',
      score: 45,
    })
  }

  const discretionary = spends.filter((transaction) => DISCRETIONARY_CATEGORIES.has(transaction.category as SpendingCategory))
  const discretionaryTotal = sum(discretionary.map(spendOf))
  if (discretionaryTotal >= 50_000) {
    const share = sum(discretionary.filter((transaction) => isWeekend(transaction.date)).map(spendOf)) / discretionaryTotal
    if (share >= 0.4) {
      candidates.push({
        id: 'weekends',
        tone: 'neutral',
        title: messages.overview_note_weekends_title(),
        body: messages.overview_note_weekends_body({ percent: formatPercent(share) }),
        score: 30,
      })
    }
  }

  const biggest = [...spends].sort((a, b) => spendOf(b) - spendOf(a)).find((transaction) => transaction.category !== 'home')
  if (biggest) {
    candidates.push({
      id: 'biggest',
      tone: 'neutral',
      title: messages.overview_note_biggest_title({ amount: formatMoneyWhole(spendOf(biggest)) }),
      body: messages.overview_note_biggest_body({
        merchant: biggest.merchant,
        date: formatDay(biggest.date),
        category: label(biggest.category).toLowerCase(),
      }),
      category: biggest.category === 'income' ? undefined : (biggest.category as SpendingCategory),
      score: 20,
    })
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ score: _score, ...insight }) => insight)
}

type Compared = { amount: string; range: string }

function spendingBody(up: boolean, sameDays: boolean, values: Compared) {
  if (up) return sameDays ? messages.overview_note_spending_more_same_days_body(values) : messages.overview_note_spending_more_range_body(values)
  return sameDays ? messages.overview_note_spending_less_same_days_body(values) : messages.overview_note_spending_less_range_body(values)
}

function categoryBody(up: boolean, sameDays: boolean, values: Compared, merchant: string | undefined) {
  if (!up) return sameDays ? messages.overview_note_category_less_same_days_body(values) : messages.overview_note_category_less_range_body(values)
  if (merchant) {
    const at = { ...values, merchant }
    return sameDays ? messages.overview_note_category_more_same_days_at_body(at) : messages.overview_note_category_more_range_at_body(at)
  }
  return sameDays ? messages.overview_note_category_more_same_days_body(values) : messages.overview_note_category_more_range_body(values)
}

function safeBody(payday: boolean, count: number, values: { perDay: string; date: string; total: string }) {
  if (payday) return count ? messages.overview_note_safe_payday_body({ ...values, count }) : messages.overview_note_safe_payday_no_bills_body(values)
  return count ? messages.overview_note_safe_month_end_body({ ...values, count }) : messages.overview_note_safe_month_end_no_bills_body(values)
}

export function topMerchant(spends: Transaction[], category: SpendingCategory) {
  const totals = new Map<string, number>()
  for (const transaction of spends) if (transaction.category === category) totals.set(transaction.merchant, (totals.get(transaction.merchant) ?? 0) + spendOf(transaction))
  return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}
