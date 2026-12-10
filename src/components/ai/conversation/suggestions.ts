import type { AiRead } from '~/lib/ai/read'
import type { Screen } from '~/lib/ai/screen'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import * as messages from '~/paraglide/messages.js'

export const EMPTY_SUGGESTIONS = [messages.ai_suggest_connect_bank, messages.ai_suggest_set_up_budget]

/** “Other” purchases before offering to sort them. */
const UNSORTED_ENOUGH = 5

function screenQuestion(screen: Screen) {
  switch (screen.page) {
    case 'overview':
      return messages.ai_suggest_overview()
    case 'transactions':
      return messages.ai_suggest_transactions()
    case 'budgets':
      return screen.view === 'goals' ? messages.ai_suggest_goals() : messages.ai_suggest_budget_attention()
    case 'accounts':
      return messages.ai_suggest_accounts()
    case 'profile':
      return messages.ai_suggest_settings()
  }
}

/** Questions worth asking about this data: the page's own, ORORA's read's, then ones that fit what's there. */
export function suggestionsFor(dashboard: Dashboard, read: AiRead | null, screen: Screen | null = null): string[] {
  const out: string[] = []
  const add = (question: string) => {
    if (out.length < 4 && !out.some((existing) => existing.toLowerCase() === question.toLowerCase())) out.push(question)
  }
  if (screen) add(screenQuestion(screen))
  read?.questions.forEach(add)
  const period = (PERIOD_OPTIONS.find((option) => option.id === dashboard.period)?.label ?? messages.ai_suggest_period_fallback()).toLowerCase()
  const over = dashboard.period !== 'this-month' && dashboard.period !== 'last-month'
  add(dashboard.period === 'this-month' ? messages.ai_suggest_spending_this_month() : over ? messages.ai_suggest_spending_over({ period }) : messages.ai_suggest_spending_period({ period }))
  if (dashboard.safeToSpend && dashboard.safeToSpend.safe > 0) add(dashboard.safeToSpend.payday ? messages.ai_suggest_safe_payday() : messages.ai_suggest_safe_month_end())
  const debt = [...dashboard.goals].filter((goal) => goal.interest && goal.remaining > 0).sort((a, b) => (b.interest?.perMonth ?? 0) - (a.interest?.perMonth ?? 0))[0]
  const card = dashboard.accounts.find((account) => account.kind === 'credit' && account.balance !== null && account.balance < 0)
  if (debt) add(messages.ai_suggest_debt_sooner({ goal: debt.goal.name }))
  else if (card && !dashboard.goals.some((goal) => goal.goal.kind === 'debt')) add(messages.ai_suggest_card({ card: card.name.toLowerCase() }))
  if (dashboard.transactions.filter((transaction) => transaction.amount < 0 && transaction.category === 'other').length >= UNSORTED_ENOUGH) add(messages.ai_suggest_sort_other())
  const mover = dashboard.insights.find((insight) => insight.category && insight.tone === 'warning')?.category ?? dashboard.categories[0]?.category
  if (mover) {
    const category = CATEGORY_LABELS[mover].toLowerCase()
    add(over ? messages.ai_suggest_category_over({ category, period }) : messages.ai_suggest_category_period({ category, period }))
  }
  if (dashboard.budgets.rows.some((budget) => budget.phase === 'active')) add(messages.ai_suggest_budgets_stay())
  else add(messages.ai_suggest_budgets_set())
  if (dashboard.recurring.payments.length > 0) add(messages.ai_suggest_subscriptions())
  add(messages.ai_suggest_biggest())
  return out
}
