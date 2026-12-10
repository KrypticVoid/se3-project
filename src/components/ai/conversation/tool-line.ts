import type { IconName } from '~/components/ui/Icon'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import * as messages from '~/paraglide/messages.js'

export type ToolPart = { id: string; name: string; input?: unknown; output?: unknown; state: string; approval?: { approved?: boolean } }

const periodName = (input: unknown) => {
  const id = (input as { period?: string } | undefined)?.period
  return PERIOD_OPTIONS.find((option) => option.id === id)?.label.toLowerCase()
}

type Line = { icon: IconName; text: string; busy: boolean }

const READ_LINES: Record<string, { icon: IconName; doing: () => string; done: () => string }> = {
  get_budgets_and_goals: { icon: 'wallet', doing: messages.ai_tool_budgets_doing, done: messages.ai_tool_budgets_done },
  get_recurring_payments: { icon: 'repeat', doing: messages.ai_tool_recurring_doing, done: messages.ai_tool_recurring_done },
  get_accounts_and_settings: { icon: 'bank', doing: messages.ai_tool_accounts_doing, done: messages.ai_tool_accounts_done },
  get_safe_to_spend: { icon: 'calendar', doing: messages.ai_tool_safe_doing, done: messages.ai_tool_safe_done },
  plan_debt_payoff: { icon: 'debt', doing: messages.ai_tool_interest_doing, done: messages.ai_tool_interest_done },
}

const SAVED_LINES: Record<string, () => string> = {
  save_budget: messages.ai_tool_budget_saved,
  delete_budget: messages.ai_tool_budget_deleted,
  save_goal: messages.ai_tool_goal_saved,
  delete_goal: messages.ai_tool_goal_deleted,
  add_transaction: messages.ai_tool_transaction_added,
  recategorize_transactions: messages.ai_tool_categories_changed,
  remove_transactions: messages.ai_tool_transactions_removed,
  count_towards_goal: messages.ai_tool_goal_updated,
  remove_statement: messages.ai_tool_statement_removed,
  change_settings: messages.ai_tool_settings_changed,
  refresh_bank: messages.ai_tool_bank_refreshed,
}

/** Shows what Ask ORORA looked at or changed, so it's clear where an answer came from. */
export function toolLine(part: ToolPart): Line | null {
  const done = part.output !== undefined || part.state === 'complete'
  const failed = part.state === 'error'
  const busy = !done && !failed
  const read = READ_LINES[part.name]
  if (read) return { icon: read.icon, text: done ? read.done() : read.doing(), busy }
  switch (part.name) {
    case 'get_spending_summary': {
      const period = periodName(part.input)
      let text: string
      if (failed) text = period ? messages.ai_tool_summary_failed({ period }) : messages.ai_tool_spending_failed()
      else if (done) text = period ? messages.ai_tool_summary_done({ period }) : messages.ai_tool_spending_done()
      else text = period ? messages.ai_tool_summary_doing({ period }) : messages.ai_tool_spending_doing()
      return { icon: 'chart', text, busy }
    }
    case 'find_transactions': {
      const words = (part.input as { text?: string } | undefined)?.text
      let text: string
      if (done) text = words ? messages.ai_tool_search_for_done({ words }) : messages.ai_tool_search_done()
      else text = words ? messages.ai_tool_search_for_doing({ words }) : messages.ai_tool_search_doing()
      return { icon: 'search', text, busy }
    }
    case 'open_page': {
      const opened = (part.output as { opened?: string } | undefined)?.opened
      return { icon: 'arrow-right', text: opened ? messages.ai_tool_open_done({ page: opened }) : messages.ai_tool_open_doing(), busy }
    }
  }
  const saved = SAVED_LINES[part.name]
  if (!saved) return null
  if (part.approval?.approved === false) return { icon: 'close', text: messages.ai_tool_not_changed(), busy: false }
  if ((part.output as { saved?: boolean } | undefined)?.saved) return { icon: 'check', text: saved(), busy: false }
  if (failed) return { icon: 'alert', text: messages.ai_tool_change_failed(), busy: false }
  return null
}
