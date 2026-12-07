import type { AiRead } from '~/lib/ai/read'
import type { Screen } from '~/lib/ai/screen'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'

export const EMPTY_SUGGESTIONS = ['Help me connect my bank', 'How should I set up a budget?']

/** “Other” purchases before offering to sort them. */
const UNSORTED_ENOUGH = 5

function screenQuestion(screen: Screen) {
  switch (screen.page) {
    case 'overview':
      return 'What stands out on my overview?'
    case 'transactions':
      return 'What stands out in these transactions?'
    case 'budgets':
      return screen.view === 'goals' ? 'How are my goals going?' : 'Which budget needs attention?'
    case 'accounts':
      return 'Give me a quick summary of my accounts'
    case 'profile':
      return 'Which settings can you change for me?'
  }
}

/** Questions worth asking about this data: the page's own, ORORA's read's, then ones that fit what's there. */
export function suggestionsFor(d: Dashboard, read: AiRead | null, screen: Screen | null = null): string[] {
  const out: string[] = []
  const add = (question: string) => {
    if (out.length < 4 && !out.some((q) => q.toLowerCase() === question.toLowerCase())) out.push(question)
  }
  if (screen) add(screenQuestion(screen))
  read?.questions.forEach(add)
  const label = (PERIOD_OPTIONS.find((p) => p.id === d.period)?.label ?? 'This month').toLowerCase()
  const when = d.period === 'this-month' || d.period === 'last-month' ? label : `over the ${label}`
  add(d.period === 'this-month' ? 'How is my spending going this month?' : `How did my spending go ${when}?`)
  if (d.safeToSpend && d.safeToSpend.safe > 0) add(`What can I safely spend until ${d.safeToSpend.payday ? 'payday' : 'month-end'}?`)
  const debt = [...d.goals].filter((g) => g.interest && g.remaining > 0).sort((a, b) => (b.interest?.perMonth ?? 0) - (a.interest?.perMonth ?? 0))[0]
  const card = d.accounts.find((a) => a.kind === 'credit' && a.balance !== null && a.balance < 0)
  if (debt) add(`How can I pay off ${debt.goal.name} sooner?`)
  else if (card && !d.goals.some((g) => g.goal.kind === 'debt')) add(`Help me pay off my ${card.name.toLowerCase()}`)
  if (d.transactions.filter((t) => t.amount < 0 && t.category === 'other').length >= UNSORTED_ENOUGH) add('Sort my “Other” purchases into categories')
  const mover = d.insights.find((i) => i.category && i.tone === 'warning')?.category ?? d.categories[0]?.category
  if (mover) add(`What did I spend on ${CATEGORY_LABELS[mover].toLowerCase()} ${when}?`)
  if (d.budgets.rows.some((r) => r.phase === 'active')) add('Will I stay within my budgets this month?')
  else add('Set budgets from what I usually spend')
  if (d.recurring.payments.length > 0) add('Which subscriptions am I paying for?')
  add('What were my biggest purchases this month?')
  return out
}
