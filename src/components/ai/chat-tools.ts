import { useEffect, useMemo, useRef } from 'react'
import { useSpending } from '~/hooks/useSpending'
import { budgetsAndGoals, findTransactions, recurringPayments, spendingSummary } from '~/lib/ai/answers'
import {
  createBudgetTool,
  createGoalTool,
  findTransactionsTool,
  plansTool,
  recurringTool,
  spendingSummaryTool,
} from '~/lib/ai/tools'
import { formatMoneyWhole, roundCents } from '~/lib/money'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import { loadDashboard } from '~/lib/spending/client'
import type { Dashboard } from '~/lib/spending/insights'
import { budgetSchema, goalSchema, type Period } from '~/lib/spending/schema'

const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`
const cents = (rand: number) => roundCents(rand * 100)

/**
 * Ask ORORA's tools, run in this browser on the data it has decrypted (the
 * definitions are in src/lib/ai/tools.ts). A tool's answer is a short summary,
 * and only that answer goes to the model. Other periods are worked out on demand
 * and kept until the dashboard changes.
 */
export function useChatTools() {
  const spending = useSpending()
  const latest = useRef(spending)
  useEffect(() => {
    latest.current = spending
  }, [spending])

  return useMemo(() => {
    let cachedFor: Dashboard | null = null
    const cache = new Map<Period, Promise<Dashboard>>()

    function current(): Dashboard {
      const d = latest.current.dashboard
      if (!d) throw new Error('The data is still loading on this device. Try again in a moment.')
      return d
    }

    function forPeriod(period: Period): Promise<Dashboard> {
      const d = current()
      if (d !== cachedFor) {
        cache.clear()
        cachedFor = d
      }
      if (period === d.period) return Promise.resolve(d)
      const { user, meta } = latest.current
      if (!meta) throw new Error('The data is still loading on this device. Try again in a moment.')
      let pending = cache.get(period)
      if (!pending) {
        pending = loadDashboard(user.id, period, meta).then((loaded) => loaded.dashboard)
        pending.catch(() => cache.delete(period))
        cache.set(period, pending)
      }
      return pending
    }

    return [
      spendingSummaryTool.client(async ({ period }) => spendingSummary(await forPeriod(period))),
      plansTool.client(() => budgetsAndGoals(current())),
      recurringTool.client(() => recurringPayments(current())),
      findTransactionsTool.client(async (query) => {
        // This month so far, and the twelve whole months before it.
        const [now, year] = await Promise.all([forPeriod('this-month'), forPeriod('12m')])
        return findTransactions([...now.transactions, ...year.transactions], now.accounts, query)
      }),
      createBudgetTool.client(async ({ category, monthlyLimit }) => {
        const existing = current().budgets.rows.find((r) => r.category === category && r.budget.period.kind === 'monthly')
        const limit = cents(monthlyLimit)
        const budget = budgetSchema.parse({
          id: existing?.id ?? newId('bud'),
          name: existing?.budget.name ?? '',
          category,
          limit,
          period: { kind: 'monthly' },
        })
        await latest.current.changeBudgets({ op: 'upsert', items: [budget] })
        const name = CATEGORY_LABELS[category]
        return {
          saved: true,
          summary: existing
            ? `Changed the ${name} budget from ${formatMoneyWhole(existing.limit)} to ${formatMoneyWhole(limit)} a month.`
            : `Set the ${name} budget to ${formatMoneyWhole(limit)} a month.`,
        }
      }),
      createGoalTool.client(async ({ name, target, alreadySaved, dueDate }) => {
        const today = current().asOf
        const goal = goalSchema.parse({
          id: newId('goal'),
          name,
          kind: 'save',
          target: cents(target),
          startAmount: cents(alreadySaved ?? 0),
          ...(dueDate && dueDate > today ? { dueDate } : {}),
          createdAt: today,
        })
        await latest.current.changeGoals({ op: 'upsert', items: [goal] })
        return { saved: true, summary: `Started the goal "${goal.name}": ${formatMoneyWhole(goal.target)}.` }
      }),
    ] as const
  }, [])
}
