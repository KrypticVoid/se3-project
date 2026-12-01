import type { IconName } from '~/components/ui/Icon'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'

export type ToolPart = { id: string; name: string; input?: unknown; output?: unknown; state: string; approval?: { approved?: boolean } }

const periodName = (input: unknown) => {
  const id = (input as { period?: string } | undefined)?.period
  return PERIOD_OPTIONS.find((p) => p.id === id)?.label.toLowerCase() ?? 'your spending'
}

/** A quiet line for each look at the data, so it's clear where an answer came from. */
export function toolLine(part: ToolPart): { icon: IconName; text: string; busy: boolean } | null {
  const done = part.output !== undefined || part.state === 'complete'
  const failed = part.state === 'error'
  const saved = (part.output as { saved?: boolean } | undefined)?.saved
  switch (part.name) {
    case 'get_spending_summary': {
      const what = periodName(part.input)
      return { icon: 'chart', text: failed ? `Couldn’t read ${what}` : done ? `Looked at ${what}` : `Looking at ${what}…`, busy: !done && !failed }
    }
    case 'get_budgets_and_goals':
      return { icon: 'wallet', text: done ? 'Checked your budgets and goals' : 'Checking your budgets and goals…', busy: !done && !failed }
    case 'get_recurring_payments':
      return { icon: 'repeat', text: done ? 'Checked your recurring payments' : 'Checking your recurring payments…', busy: !done && !failed }
    case 'find_transactions': {
      const words = (part.input as { text?: string } | undefined)?.text
      const what = words ? `your transactions for “${words}”` : 'your transactions'
      return { icon: 'search', text: done ? `Searched ${what}` : `Searching ${what}…`, busy: !done && !failed }
    }
    case 'create_budget':
    case 'create_savings_goal': {
      if (part.approval?.approved === false) return { icon: 'close', text: 'Not changed', busy: false }
      if (saved) return { icon: 'check', text: part.name === 'create_budget' ? 'Budget saved' : 'Goal saved', busy: false }
      return null
    }
    default:
      return null
  }
}
