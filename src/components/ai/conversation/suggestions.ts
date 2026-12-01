import type { AiRead } from '~/lib/ai/read'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'

/** With nothing in yet, the one question worth asking doesn't need any data. */
export const EMPTY_SUGGESTIONS = ['How should I set up a budget?']

/** Questions worth asking about this data: ORORA's read's own, then ones that fit what's there. */
export function suggestionsFor(d: Dashboard, read: AiRead | null): string[] {
  const out: string[] = []
  const add = (question: string) => {
    if (out.length < 4 && !out.some((q) => q.toLowerCase() === question.toLowerCase())) out.push(question)
  }
  read?.questions.forEach(add)
  const label = (PERIOD_OPTIONS.find((p) => p.id === d.period)?.label ?? 'This month').toLowerCase()
  const when = d.period === 'this-month' || d.period === 'last-month' ? label : `over the ${label}`
  add(d.period === 'this-month' ? 'How is my spending going this month?' : `How did my spending go ${when}?`)
  const mover = d.insights.find((i) => i.category && i.tone === 'warning')?.category ?? d.categories[0]?.category
  if (mover) add(`What did I spend on ${CATEGORY_LABELS[mover].toLowerCase()} ${when}?`)
  if (d.budgets.rows.some((r) => r.phase === 'active')) add('Will I stay within my budgets this month?')
  else add('Suggest a budget based on what I spend')
  if (d.recurring.payments.length > 0) add('Which subscriptions am I paying for?')
  add('What were my biggest purchases this month?')
  return out
}
