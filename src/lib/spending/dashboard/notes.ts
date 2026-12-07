import { formatDay, formatDayYear, isWeekend } from '~/lib/dates'
import { formatMoneyWhole, formatPercent } from '~/lib/money'
import { plural } from '~/lib/plural'
import { DISCRETIONARY_CATEGORIES, type SpendingCategory } from '../categories'
import { formatRate, monthsText, paymentToClear } from '../interest'
import type { Transaction } from '../schema'
import { label, spendOf, sum } from './shared'
import type { Dashboard, Insight } from './types'

// The "Worth knowing" notes: what changed, what to watch, and good news.

export function buildInsights(d: Dashboard, spends: Transaction[]): Insight[] {
  const candidates: (Insight & { score: number })[] = []
  const comparedTo = d.period === 'this-month' ? 'the same days last month' : `in ${d.window.previousLabel}`

  // Budget alerts: one insight per kind, so they don't crowd out everything else.
  const active = d.budgets.rows.filter((r) => r.phase === 'active')
  const over = active.filter((r) => r.status === 'over').sort((a, b) => b.spent - b.limit - (a.spent - a.limit))
  const heading = active.filter((r) => r.status === 'near' && r.projected > r.limit)
  const listOf = (names: string[]) =>
    names.length <= 2 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
  const [worst] = over
  if (worst && over.length === 1) {
    candidates.push({
      id: `budget-over-${worst.id}`,
      tone: 'warning',
      title: `${worst.name} is over budget`,
      body: `You've spent ${formatMoneyWhole(worst.spent)} of your ${formatMoneyWhole(worst.limit)} budget${worst.budget.period.kind === 'monthly' ? ' this month' : ''}.`,
      category: worst.category ?? undefined,
      score: 100,
    })
  } else if (worst) {
    candidates.push({
      id: 'budget-over',
      tone: 'warning',
      title: `${over.length} budgets are over`,
      body: `${listOf(over.map((r) => `${r.name} (${formatMoneyWhole(r.spent - r.limit)} over)`))}.`,
      category: worst.category ?? undefined,
      score: 100,
    })
  }
  const [next] = heading
  if (next) {
    candidates.push({
      id: 'budget-near',
      tone: 'warning',
      title: heading.length === 1 ? `${next.name} could go over budget` : `${heading.length} budgets could go over`,
      body:
        heading.length === 1
          ? `At this pace you'll spend about ${formatMoneyWhole(next.projected)} by ${formatDay(next.window.to)}, ${formatMoneyWhole(next.projected - next.limit)} more than your ${formatMoneyWhole(next.limit)} budget.`
          : `At this pace, ${listOf(heading.map((r) => r.name))} will pass their limits.`,
      category: next.category ?? undefined,
      score: 90,
    })
  }

  for (const row of d.goals) {
    const { goal } = row
    const saving = goal.kind === 'save'
    if (row.status === 'done') {
      candidates.push({
        id: `goal-done-${goal.id}`,
        tone: 'positive',
        title: saving ? `You reached ${goal.name}` : `${goal.name} is paid off`,
        body: saving
          ? `${formatMoneyWhole(row.current)} saved of ${formatMoneyWhole(goal.target)}. Time to set the next one?`
          : `All ${formatMoneyWhole(goal.target)} of it. Nicely done.`,
        score: 85,
      })
    } else if (row.status === 'behind' && row.monthlyNeeded && goal.dueDate) {
      candidates.push({
        id: `goal-behind-${goal.id}`,
        tone: 'warning',
        title: `${goal.name} is falling behind`,
        body: saving
          ? `To reach ${formatMoneyWhole(goal.target)} by ${formatDayYear(goal.dueDate)}, put away about ${formatMoneyWhole(row.monthlyNeeded)} a month.`
          : `To clear it by ${formatDayYear(goal.dueDate)}, pay about ${formatMoneyWhole(row.monthlyNeeded)} a month.`,
        score: 80,
      })
    } else if (row.thisMonth > 0) {
      candidates.push({
        id: `goal-progress-${goal.id}`,
        tone: 'positive',
        title: saving
          ? `${formatMoneyWhole(row.thisMonth)} into ${goal.name} this month`
          : `${formatMoneyWhole(row.thisMonth)} off ${goal.name} this month`,
        body: `You're ${formatPercent(row.progress)} of the way there.`,
        score: 50,
      })
    }
  }

  // The debt costing the most in interest, and what paying a little more would save.
  const costly = d.goals
    .flatMap((row) => (row.interest && row.remaining > 0 ? [{ row, interest: row.interest }] : []))
    .sort((a, b) => b.interest.perMonth - a.interest.perMonth)[0]
  if (costly && costly.interest.perMonth >= 1_000) {
    const { row, interest } = costly
    const change = interest.suggestion?.change
    candidates.push({
      id: `interest-${row.goal.id}`,
      tone: 'warning',
      title: `${row.goal.name} costs about ${formatMoneyWhole(interest.perMonth)} a month in interest`,
      body:
        interest.suggestion && change?.monthsSooner && change.interestSaved
          ? `Paying ${formatMoneyWhole(interest.suggestion.extra)} more a month clears it ${monthsText(change.monthsSooner)} sooner and saves about ${formatMoneyWhole(change.interestSaved)}.`
          : interest.payment === null
            ? `At ${formatRate(interest.rate)} a year. Paying about ${formatMoneyWhole(paymentToClear(interest.owed, interest.rate, 12))} a month would clear it within a year.`
            : `At ${formatRate(interest.rate)} a year, on ${formatMoneyWhole(interest.owed)} still owed.`,
      score: 78,
    })
  }
  const tracked = new Set(d.goals.flatMap((row) => (row.goal.kind === 'debt' && row.goal.accountId ? [row.goal.accountId] : [])))
  const untracked = d.accounts.find((a) => a.kind === 'credit' && a.balance !== null && a.balance <= -50_000 && !tracked.has(a.id))
  if (untracked?.balance && !d.goals.some((row) => row.interest)) {
    candidates.push({
      id: `credit-${untracked.id}`,
      tone: 'neutral',
      title: `${untracked.name} owes ${formatMoneyWhole(-untracked.balance)}`,
      body: 'Add it as a debt with its interest rate to see what it costs you and how much paying it off sooner saves.',
      score: 35,
    })
  }

  // Only about now, so only when the period runs to today.
  const safe = d.period === 'this-month' ? d.safeToSpend : null
  if (safe) {
    const by = safe.payday ? `payday on ${formatDay(safe.until)}` : `the end of the month`
    const bills = `${plural(safe.bills.length, 'debit order')} still to go off`
    if (safe.safe < 0) {
      candidates.push({
        id: 'safe-short',
        tone: 'warning',
        title: `Debit orders could take ${safe.accounts[0] ?? 'your account'} below zero`,
        body: `The ${bills} before ${by} come to ${formatMoneyWhole(safe.billsTotal)}, ${formatMoneyWhole(-safe.safe)} more than is in it now.`,
        score: 95,
      })
    } else {
      candidates.push({
        id: 'safe-to-spend',
        tone: 'neutral',
        title: `${formatMoneyWhole(safe.safe)} safe to spend until ${safe.payday ? 'payday' : 'month-end'}`,
        body: safe.bills.length
          ? `About ${formatMoneyWhole(safe.perDay ?? 0)} a day until ${by}, after the ${bills} (${formatMoneyWhole(safe.billsTotal)}).`
          : `About ${formatMoneyWhole(safe.perDay ?? 0)} a day until ${by}, with no debit orders due before then.`,
        score: 82,
      })
    }
  }

  const total = d.totals.spent
  if (total.change !== null && total.previous !== null && Math.abs(total.change) >= 0.05) {
    const difference = Math.abs(total.current - total.previous)
    const up = total.change > 0
    candidates.push({
      id: 'total-change',
      tone: up ? 'warning' : 'positive',
      title: `Spending is ${up ? 'up' : 'down'} ${formatPercent(Math.abs(total.change))}`,
      body: `That's ${formatMoneyWhole(difference)} ${up ? 'more' : 'less'} than ${comparedTo}.`,
      score: 60 + Math.min(30, Math.abs(total.change) * 100),
    })
  }

  const movers = d.categories
    .filter((c) => c.previous !== null && c.previous > 0 && c.change !== null)
    .map((c) => ({ ...c, difference: c.spent - (c.previous ?? 0) }))
    .filter((c) => Math.abs(c.difference) >= 30_000 && Math.abs(c.change ?? 0) >= 0.15)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))
  const mover = movers[0]
  if (mover && mover.change !== null) {
    const up = mover.difference > 0
    const top = topMerchant(spends, mover.category)
    candidates.push({
      id: `mover-${mover.category}`,
      tone: up ? 'warning' : 'positive',
      title: `${label(mover.category)} is ${up ? 'up' : 'down'} ${formatPercent(Math.abs(mover.change))}`,
      body: `${formatMoneyWhole(Math.abs(mover.difference))} ${up ? 'more' : 'less'} than ${comparedTo}${up && top ? `, mostly at ${top}` : ''}.`,
      category: mover.category,
      score: 70,
    })
  }

  for (const p of d.recurring.payments) {
    if (p.previousAmount !== null && p.amount > p.previousAmount) {
      candidates.push({
        id: `price-${p.merchant}`,
        tone: 'warning',
        title: `${p.merchant} went up to ${formatMoneyWhole(p.amount)}`,
        body: `It was ${formatMoneyWhole(p.previousAmount)} a month: ${formatMoneyWhole((p.amount - p.previousAmount) * 12)} more a year.`,
        category: p.category,
        score: 75,
      })
    }
  }

  const subscriptions = d.recurring.payments.filter((p) => p.kind === 'subscription')
  if (subscriptions.length >= 2) {
    const names = subscriptions.map((p) => p.merchant)
    const shown = names.slice(0, 3).join(', ')
    candidates.push({
      id: 'subscriptions',
      tone: 'neutral',
      title: `${formatMoneyWhole(sum(subscriptions.map((p) => p.amount)))} a month on ${subscriptions.length} subscriptions`,
      body: names.length > 3 ? `${shown} and ${names.length - 3} more.` : `${shown}.`,
      category: 'subscriptions',
      score: 40,
    })
  }

  const cancelled = d.recurring.cancelled[0]
  if (cancelled) {
    candidates.push({
      id: `cancelled-${cancelled.merchant}`,
      tone: 'positive',
      title: `No more ${cancelled.merchant}`,
      body: `Its last charge was on ${formatDay(cancelled.lastDate)}, which saves you ${formatMoneyWhole(cancelled.amount)} a month.`,
      category: 'subscriptions',
      score: 45,
    })
  }

  const discretionary = spends.filter((t) => DISCRETIONARY_CATEGORIES.has(t.category as SpendingCategory))
  const discretionaryTotal = sum(discretionary.map(spendOf))
  if (discretionaryTotal >= 50_000) {
    const share = sum(discretionary.filter((t) => isWeekend(t.date)).map(spendOf)) / discretionaryTotal
    if (share >= 0.4) {
      candidates.push({
        id: 'weekends',
        tone: 'neutral',
        title: 'Weekends cost the most',
        body: `${formatPercent(share)} of your eating out, shopping, entertainment and travel spending happened on a Saturday or Sunday.`,
        score: 30,
      })
    }
  }

  const biggest = [...spends].sort((a, b) => spendOf(b) - spendOf(a)).find((t) => t.category !== 'home')
  if (biggest) {
    candidates.push({
      id: 'biggest',
      tone: 'neutral',
      title: `Biggest purchase: ${formatMoneyWhole(spendOf(biggest))}`,
      body: `${biggest.merchant} on ${formatDay(biggest.date)}, in ${label(biggest.category).toLowerCase()}.`,
      category: biggest.category === 'income' ? undefined : (biggest.category as SpendingCategory),
      score: 20,
    })
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ score: _score, ...insight }) => insight)
}

export function topMerchant(spends: Transaction[], category: SpendingCategory) {
  const totals = new Map<string, number>()
  for (const t of spends) if (t.category === category) totals.set(t.merchant, (totals.get(t.merchant) ?? 0) + spendOf(t))
  return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}
