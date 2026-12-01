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

export function budgetItems(d: Dashboard): PlanGroup<PlanItem>[] {
  return budgetGroups(d.budgets.rows).map((g) => ({
    ...g,
    rows: g.rows.map((r) => {
      const w = budgetWords(r)
      return { id: r.id, name: r.name, word: w.word, tone: w.tone, chip: r.category ?? 'flag' }
    }),
  }))
}

export function goalItems(d: Dashboard): PlanGroup<PlanItem>[] {
  return goalGroups(d.goals, d.asOf).map((g) => ({
    ...g,
    rows: g.rows.map((r) => {
      const w = goalWords(r, d.asOf)
      return { id: r.goal.id, name: r.goal.name, word: w.word, tone: w.tone, chip: r.goal.kind === 'save' ? 'savings' : 'debt' }
    }),
  }))
}
