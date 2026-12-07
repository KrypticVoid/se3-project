import type { IconName } from '~/components/ui/Icon'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'

export type ToolPart = { id: string; name: string; input?: unknown; output?: unknown; state: string; approval?: { approved?: boolean } }

const periodName = (input: unknown) => {
  const id = (input as { period?: string } | undefined)?.period
  return PERIOD_OPTIONS.find((p) => p.id === id)?.label.toLowerCase() ?? 'your spending'
}

type Line = { icon: IconName; text: string; busy: boolean }

const READ_LINES: Record<string, { icon: IconName; doing: string; done: string }> = {
  get_budgets_and_goals: { icon: 'wallet', doing: 'Checking your budgets and goals…', done: 'Checked your budgets and goals' },
  get_recurring_payments: { icon: 'repeat', doing: 'Checking your recurring payments…', done: 'Checked your recurring payments' },
  get_accounts_and_settings: { icon: 'bank', doing: 'Checking your accounts…', done: 'Checked your accounts and settings' },
  get_safe_to_spend: { icon: 'calendar', doing: 'Working out what’s safe to spend…', done: 'Worked out what’s safe to spend' },
  plan_debt_payoff: { icon: 'debt', doing: 'Working out the interest…', done: 'Worked out the interest' },
}

const SAVED_LINES: Record<string, string> = {
  save_budget: 'Budget saved',
  delete_budget: 'Budget deleted',
  save_goal: 'Goal saved',
  delete_goal: 'Goal deleted',
  add_transaction: 'Transaction added',
  recategorize_transactions: 'Categories changed',
  remove_transactions: 'Transactions removed',
  count_towards_goal: 'Goal updated',
  remove_statement: 'Statement removed',
  change_settings: 'Settings changed',
  refresh_bank: 'Asked your banks for the latest',
}

/** Shows what Ask ORORA looked at or changed, so it's clear where an answer came from. */
export function toolLine(part: ToolPart): Line | null {
  const done = part.output !== undefined || part.state === 'complete'
  const failed = part.state === 'error'
  const busy = !done && !failed
  const read = READ_LINES[part.name]
  if (read) return { icon: read.icon, text: done ? read.done : read.doing, busy }
  switch (part.name) {
    case 'get_spending_summary': {
      const what = periodName(part.input)
      return { icon: 'chart', text: failed ? `Couldn’t read ${what}` : done ? `Looked at ${what}` : `Looking at ${what}…`, busy }
    }
    case 'find_transactions': {
      const words = (part.input as { text?: string } | undefined)?.text
      const what = words ? `your transactions for “${words}”` : 'your transactions'
      return { icon: 'search', text: done ? `Searched ${what}` : `Searching ${what}…`, busy }
    }
    case 'open_page': {
      const opened = (part.output as { opened?: string } | undefined)?.opened
      return { icon: 'arrow-right', text: opened ? `Opened ${opened}` : 'Opening…', busy }
    }
  }
  const saved = SAVED_LINES[part.name]
  if (!saved) return null
  if (part.approval?.approved === false) return { icon: 'close', text: 'Not changed', busy: false }
  if ((part.output as { saved?: boolean } | undefined)?.saved) return { icon: 'check', text: saved, busy: false }
  if (failed) return { icon: 'alert', text: 'Couldn’t make that change', busy: false }
  return null
}
