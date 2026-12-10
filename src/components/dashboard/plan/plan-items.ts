import type { IconName } from '~/components/ui/Icon'
import type { Category } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import { budgetGroups, budgetWords, goalGroups, goalWords, type PlanGroup, type Tone } from '~/lib/spending/plan-words'

export type PlanView = 'budgets' | 'goals'

export type PlanItem = {
  id: string
  name: string
  /** How it's going, in a word or two. */
  word: string
  tone: Tone
  chip: Category | IconName
}

export function budgetItems(dashboard: Dashboard): PlanGroup<PlanItem>[] {
  return budgetGroups(dashboard.budgets.rows).map((group) => ({
    ...group,
    rows: group.rows.map((budget) => {
      const words = budgetWords(budget)
      return { id: budget.id, name: budget.name, word: words.word, tone: words.tone, chip: budget.category ?? 'flag' }
    }),
  }))
}

export function goalItems(dashboard: Dashboard): PlanGroup<PlanItem>[] {
  return goalGroups(dashboard.goals, dashboard.asOf).map((group) => ({
    ...group,
    rows: group.rows.map((goal) => {
      const words = goalWords(goal, dashboard.asOf)
      return { id: goal.goal.id, name: goal.goal.name, word: words.word, tone: words.tone, chip: goal.goal.kind === 'save' ? 'savings' : 'debt' }
    }),
  }))
}
