import { formatDay, formatDayYear } from '~/lib/dates'
import { formatMoneyWholeOrCents, formatSignedMoney } from '~/lib/money'
import { accountLabel } from '~/lib/spending/accounts'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import { formatRate } from '~/lib/spending/interest'
import { budgetName, type Dashboard, type DashboardTransaction } from '~/lib/spending/insights'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { Budget, Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import type { AppSettings } from './answers'
import {
  budgetToDelete,
  budgetToSave,
  goalToDelete,
  goalToSave,
  statementToRemove,
  ToolProblem,
  transactionsToRecategorize,
  transactionsToRemove,
  transactionToAdd,
  transactionToCount,
} from './changes'
import type {
  AddTransactionInput,
  ChangeSettingsInput,
  CountTowardsGoalInput,
  RecategorizeTransactionsInput,
  SaveBudgetInput,
  SaveGoalInput,
} from './tools'

/** A change Ask ORORA wants to make, in the words the approval card shows. */
export type Proposal = {
  title: string
  lines: string[]
  note: string | null
  confirm: string
  /** Removes something: the yes is styled as a warning. */
  removes: boolean
  /** Set when it can't be done; the card then only offers to dismiss it. */
  problem: string | null
}

const SHOWN_TRANSACTIONS = 3
/** Whole rands, or to the cent when there are cents: the card shows exactly what's saved. */
const money = formatMoneyWholeOrCents

const proposal = (title: string, lines: string[], confirm: string, extra: Partial<Proposal> = {}): Proposal => ({
  title,
  lines,
  note: null,
  confirm,
  removes: false,
  problem: null,
  ...extra,
})

/** "R 2 500 a month", or "R 6 000, 1 Dec – 15 Dec 2026". */
const budgetLimit = (budget: Budget) =>
  budget.period.kind === 'monthly'
    ? messages.ai_proposal_budget_monthly({ amount: money(budget.limit) })
    : `${money(budget.limit)}, ${formatDay(budget.period.from)} – ${formatDayYear(budget.period.to)}`

export const budgetLine = (budget: Budget) => `${budgetName(budget)} · ${budgetLimit(budget)}`

/** "Car loan · R 80 000 owed, by Dec 2027", with a debt's rate and repayment on the next line. */
function goalLines(goal: Goal, dashboard: Pick<Dashboard, 'accounts'>, amount = goal.target): string[] {
  const debt = goal.kind === 'debt'
  const total = money(amount)
  const date = goal.dueDate ? formatDayYear(goal.dueDate) : null
  let target: string
  if (date) target = debt ? messages.ai_proposal_goal_owed_by({ amount: total, date }) : messages.ai_proposal_goal_by({ amount: total, date })
  else target = debt ? messages.ai_proposal_goal_owed({ amount: total }) : total
  const lines = [`${goal.name} · ${target}`]
  if (debt) {
    const terms = [
      goal.interestRate !== undefined ? messages.ai_proposal_goal_rate({ rate: formatRate(goal.interestRate) }) : null,
      goal.repayment ? messages.ai_proposal_goal_repayment({ amount: money(goal.repayment) }) : null,
      goal.accountId ? messages.ai_proposal_goal_follows({ account: accountLabel(goal.accountId, dashboard.accounts) }) : null,
    ].filter(Boolean)
    if (terms.length) lines.push(terms.join(' · '))
  }
  return lines
}

const transactionLine = (transaction: Pick<DashboardTransaction, 'merchant' | 'date' | 'amount'>) => `${transaction.merchant} · ${formatDay(transaction.date)} · ${formatSignedMoney(transaction.amount)}`

function transactionLines(rows: DashboardTransaction[]) {
  const lines = rows.slice(0, SHOWN_TRANSACTIONS).map(transactionLine)
  if (rows.length > SHOWN_TRANSACTIONS) lines.push(messages.ai_proposal_more({ count: rows.length - SHOWN_TRANSACTIONS }))
  return lines
}

const THEME_WORDS = { light: messages.ai_setting_theme_light, dark: messages.ai_setting_theme_dark, system: messages.ai_setting_theme_system }
const onOff = (on: boolean | null) => (on === null ? messages.ai_setting_not_chosen() : on ? messages.ai_setting_on() : messages.ai_setting_off())
const periodWords = (id: string) => PERIOD_OPTIONS.find((option) => option.id === id)?.label.toLowerCase() ?? id

export type SettingChange = { label: string; next: string; now: string }

export function settingChanges(input: ChangeSettingsInput, now: AppSettings): SettingChange[] {
  const changes: SettingChange[] = []
  const add = (label: string, next: string, current: string) => {
    if (next !== current) changes.push({ label, next, now: current })
  }
  if (input.theme) add(messages.ai_setting_theme(), THEME_WORDS[input.theme](), THEME_WORDS[now.theme]())
  if (input.defaultPeriod) add(messages.ai_setting_default_period(), periodWords(input.defaultPeriod), periodWords(now.defaultPeriod))
  if (input.overviewRead !== undefined) add(messages.ai_setting_overview_read(), onOff(input.overviewRead), onOff(now.overviewRead))
  if (input.sortStatementsWithAi !== undefined) add(messages.ai_setting_sort_statements(), onOff(input.sortStatementsWithAi), onOff(now.sortStatementsWithAi))
  if (input.addShortcut !== undefined) add(messages.ai_setting_add_shortcut(), onOff(input.addShortcut), onOff(now.addShortcut))
  return changes
}

/** What the card shows for a tool's arguments, worked out the same way the change will be made. */
export function proposalFor(toolName: string, args: unknown, dashboard: Dashboard, settings: AppSettings): Proposal {
  try {
    switch (toolName) {
      case 'save_budget': {
        const { budget, before } = budgetToSave(args as SaveBudgetInput, dashboard)
        const note = before && before.limit !== budget.limit ? messages.ai_proposal_budget_now({ limit: budgetLimit(before) }) : null
        return before
          ? proposal(messages.ai_proposal_budget_change_title(), [budgetLine(budget)], messages.ai_proposal_budget_change_confirm(), { note })
          : proposal(messages.ai_proposal_budget_set_title(), [budgetLine(budget)], messages.ai_proposal_budget_set_confirm(), { note })
      }
      case 'delete_budget': {
        const budget = budgetToDelete((args as { budgetId: string }).budgetId, dashboard)
        return proposal(messages.ai_proposal_budget_delete_title(), [budgetLine(budget)], messages.ai_proposal_budget_delete_confirm(), {
          note: messages.ai_proposal_budget_delete_note(),
          removes: true,
        })
      }
      case 'save_goal': {
        const { goal, before, amount } = goalToSave(args as SaveGoalInput, dashboard)
        const note = goal.kind === 'save' && goal.startAmount ? messages.ai_proposal_goal_already_saved({ amount: money(goal.startAmount) }) : null
        const lines = goalLines(goal, dashboard, amount)
        if (before) return proposal(messages.ai_proposal_goal_change_title(), lines, messages.ai_proposal_goal_change_confirm(), { note })
        return goal.kind === 'save'
          ? proposal(messages.ai_proposal_goal_start_title(), lines, messages.ai_proposal_goal_start_confirm(), { note })
          : proposal(messages.ai_proposal_debt_track_title(), lines, messages.ai_proposal_debt_track_confirm(), { note })
      }
      case 'delete_goal': {
        const goal = goalToDelete((args as { goalId: string }).goalId, dashboard)
        return proposal(messages.ai_proposal_goal_delete_title(), goalLines(goal, dashboard).slice(0, 1), messages.ai_proposal_goal_delete_confirm(), {
          note: messages.ai_proposal_goal_delete_note(),
          removes: true,
        })
      }
      case 'add_transaction': {
        const transaction = transactionToAdd(args as AddTransactionInput, dashboard)
        const goal = transaction.goalId ? dashboard.goals.find((row) => row.goal.id === transaction.goalId)?.goal : undefined
        const what = goal ? messages.ai_proposal_towards_goal({ goal: goal.name }) : CATEGORY_LABELS[transaction.category]
        const lines = [`${transaction.merchant} · ${formatSignedMoney(transaction.amount)}`, `${what} · ${formatDayYear(transaction.date)} · ${accountLabel(transaction.accountId, dashboard.accounts)}`]
        return proposal(messages.ai_proposal_add_title(), lines, messages.ai_proposal_add_confirm(), {
          note: transaction.description && !goal ? transaction.description : null,
        })
      }
      case 'recategorize_transactions': {
        const { rows, category, skipped } = transactionsToRecategorize(args as RecategorizeTransactionsInput, dashboard)
        const count = rows.length
        let title: string
        if (category) {
          const to = CATEGORY_LABELS[category]
          title = count === 1 ? messages.ai_proposal_move_title_one({ category: to }) : messages.ai_proposal_move_title({ count, category: to })
        } else title = count === 1 ? messages.ai_proposal_move_bank_title_one() : messages.ai_proposal_move_bank_title({ count })
        return proposal(title, transactionLines(rows), messages.ai_proposal_move_confirm(), {
          note: skipped ? messages.ai_proposal_move_skipped({ count: skipped }) : null,
        })
      }
      case 'remove_transactions': {
        const { own, bank } = transactionsToRemove((args as { transactionIds: string[] }).transactionIds, dashboard)
        const rows = [...own, ...bank]
        const title = rows.length === 1 ? messages.ai_proposal_remove_title_one() : messages.ai_proposal_remove_title({ count: rows.length })
        let note: string | null = null
        if (bank.length && bank.length < rows.length) note = messages.ai_proposal_remove_note_bank_some({ count: bank.length })
        else if (bank.length) note = rows.length === 1 ? messages.ai_proposal_remove_note_bank_one() : messages.ai_proposal_remove_note_bank_all()
        return proposal(title, transactionLines(rows), messages.ai_proposal_remove_confirm(), { note, removes: true })
      }
      case 'count_towards_goal': {
        const { transaction, goal, before } = transactionToCount(args as CountTowardsGoalInput, dashboard)
        if (goal) return proposal(messages.ai_proposal_count_title({ goal: goal.name }), [transactionLine(transaction)], messages.ai_proposal_count_confirm(), { note: messages.ai_proposal_count_note() })
        const title = before ? messages.ai_proposal_uncount_title({ goal: before.name }) : messages.ai_proposal_uncount_title_unnamed()
        return proposal(title, [transactionLine(transaction)], messages.ai_proposal_uncount_confirm())
      }
      case 'remove_statement': {
        const statement = statementToRemove((args as { statementId: string }).statementId, dashboard)
        const line = `${statement.fileName} · ${formatDay(statement.from)} – ${formatDayYear(statement.to)}`
        return proposal(messages.ai_proposal_statement_title(), [line], messages.ai_proposal_statement_confirm(), {
          note: statement.imported === 1 ? messages.ai_proposal_statement_note_one() : messages.ai_proposal_statement_note({ count: statement.imported }),
          removes: true,
        })
      }
      case 'change_settings': {
        const changes = settingChanges(args as ChangeSettingsInput, settings)
        if (!changes.length) throw new ToolProblem(messages.ai_problem_settings_unchanged())
        const lines = changes.map((change) => messages.ai_proposal_setting_line({ setting: change.label, next: change.next, now: change.now }))
        const title = changes.length === 1 ? messages.ai_proposal_settings_title_one() : messages.ai_proposal_settings_title()
        return proposal(title, lines, messages.ai_proposal_settings_confirm())
      }
      default:
        return proposal(messages.ai_proposal_default_title(), [], messages.ai_proposal_default_confirm())
    }
  } catch (error) {
    if (!(error instanceof ToolProblem)) throw error
    return proposal(messages.ai_proposal_problem_title(), [], messages.common_dismiss(), { problem: error.message })
  }
}
