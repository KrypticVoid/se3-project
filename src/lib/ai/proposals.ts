import { formatDay, formatDayYear } from '~/lib/dates'
import { formatMoneyWholeOrCents, formatSignedMoney } from '~/lib/money'
import { plural } from '~/lib/plural'
import { accountLabel } from '~/lib/spending/accounts'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import { formatRate } from '~/lib/spending/interest'
import { budgetName, type Dashboard, type DashboardTransaction } from '~/lib/spending/insights'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { Budget, Goal } from '~/lib/spending/schema'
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
const budgetLimit = (b: Budget) =>
  b.period.kind === 'monthly'
    ? `${money(b.limit)} a month`
    : `${money(b.limit)}, ${formatDay(b.period.from)} – ${formatDayYear(b.period.to)}`

export const budgetLine = (b: Budget) => `${budgetName(b)} · ${budgetLimit(b)}`

/** "Car loan · R 80 000 owed, by Dec 2027", with a debt's rate and repayment on the next line. */
function goalLines(g: Goal, d: Pick<Dashboard, 'accounts'>, amount = g.target): string[] {
  const by = g.dueDate ? ` by ${formatDayYear(g.dueDate)}` : ''
  const lines = [`${g.name} · ${money(amount)}${g.kind === 'debt' ? ' owed' : ''}${by}`]
  if (g.kind === 'debt') {
    const terms = [
      g.interestRate !== undefined ? `${formatRate(g.interestRate)} a year` : null,
      g.repayment ? `paying ${money(g.repayment)} a month` : null,
      g.accountId ? `follows ${accountLabel(g.accountId, d.accounts)}` : null,
    ].filter(Boolean)
    if (terms.length) lines.push(terms.join(' · '))
  }
  return lines
}

const transactionLine = (t: Pick<DashboardTransaction, 'merchant' | 'date' | 'amount'>) => `${t.merchant} · ${formatDay(t.date)} · ${formatSignedMoney(t.amount)}`

function transactionLines(rows: DashboardTransaction[]) {
  const lines = rows.slice(0, SHOWN_TRANSACTIONS).map(transactionLine)
  if (rows.length > SHOWN_TRANSACTIONS) lines.push(`and ${rows.length - SHOWN_TRANSACTIONS} more`)
  return lines
}

const THEME_WORDS = { light: 'light', dark: 'dark', system: 'the device’s' } as const
const onOff = (on: boolean | null) => (on === null ? 'not chosen' : on ? 'on' : 'off')
const periodWords = (id: string) => PERIOD_OPTIONS.find((p) => p.id === id)?.label.toLowerCase() ?? id

export type SettingChange = { label: string; next: string; now: string }

export function settingChanges(input: ChangeSettingsInput, now: AppSettings): SettingChange[] {
  const changes: SettingChange[] = []
  const add = (label: string, next: string, current: string) => {
    if (next !== current) changes.push({ label, next, now: current })
  }
  if (input.theme) add('Theme', THEME_WORDS[input.theme], THEME_WORDS[now.theme])
  if (input.defaultPeriod) add('Pages open on', periodWords(input.defaultPeriod), periodWords(now.defaultPeriod))
  if (input.overviewRead !== undefined) add('ORORA’s read on the overview', onOff(input.overviewRead), onOff(now.overviewRead))
  if (input.sortStatementsWithAi !== undefined) add('Sort statements with AI', onOff(input.sortStatementsWithAi), onOff(now.sortStatementsWithAi))
  if (input.addShortcut !== undefined) add('N to add', onOff(input.addShortcut), onOff(now.addShortcut))
  return changes
}

/** What the card shows for a tool's arguments, worked out the same way the change will be made. */
export function proposalFor(toolName: string, args: unknown, d: Dashboard, settings: AppSettings): Proposal {
  try {
    switch (toolName) {
      case 'save_budget': {
        const { budget, before } = budgetToSave(args as SaveBudgetInput, d)
        const note = before && before.limit !== budget.limit ? `Now ${budgetLimit(before)}.` : null
        return proposal(before ? 'Change this budget?' : 'Set this budget?', [budgetLine(budget)], before ? 'Change budget' : 'Set budget', { note })
      }
      case 'delete_budget': {
        const budget = budgetToDelete((args as { budgetId: string }).budgetId, d)
        return proposal('Delete this budget?', [budgetLine(budget)], 'Delete budget', { note: 'Its purchases stay.', removes: true })
      }
      case 'save_goal': {
        const { goal, before, amount } = goalToSave(args as SaveGoalInput, d)
        const title = before ? 'Change this goal?' : goal.kind === 'save' ? 'Start this savings goal?' : 'Track this debt?'
        const note = goal.kind === 'save' && goal.startAmount ? `${money(goal.startAmount)} already saved.` : null
        return proposal(title, goalLines(goal, d, amount), before ? 'Save goal' : goal.kind === 'save' ? 'Start goal' : 'Track debt', { note })
      }
      case 'delete_goal': {
        const goal = goalToDelete((args as { goalId: string }).goalId, d)
        return proposal('Delete this goal?', goalLines(goal, d).slice(0, 1), 'Delete goal', { note: 'Its transactions stay.', removes: true })
      }
      case 'add_transaction': {
        const t = transactionToAdd(args as AddTransactionInput, d)
        const goal = t.goalId ? d.goals.find((g) => g.goal.id === t.goalId)?.goal : undefined
        const what = goal ? `Towards ${goal.name}` : CATEGORY_LABELS[t.category]
        return proposal('Add this transaction?', [`${t.merchant} · ${formatSignedMoney(t.amount)}`, `${what} · ${formatDayYear(t.date)} · ${accountLabel(t.accountId, d.accounts)}`], 'Add it', {
          note: t.description && !goal ? t.description : null,
        })
      }
      case 'recategorize_transactions': {
        const { rows, category, skipped } = transactionsToRecategorize(args as RecategorizeTransactionsInput, d)
        const to = category ? CATEGORY_LABELS[category] : 'their bank’s categories'
        const title = rows.length === 1 ? `Move this purchase to ${to}?` : `Move ${rows.length} purchases to ${to}?`
        return proposal(title, transactionLines(rows), 'Move them', {
          note: skipped ? `${plural(skipped, 'other')} can’t take a spending category, so they stay as they are.` : null,
        })
      }
      case 'remove_transactions': {
        const { own, bank } = transactionsToRemove((args as { transactionIds: string[] }).transactionIds, d)
        const rows = [...own, ...bank]
        const title = rows.length === 1 ? 'Remove this transaction?' : `Remove ${rows.length} transactions?`
        const them = bank.length === 1 ? 'it' : 'them'
        const who = bank.length === rows.length ? (rows.length === 1 ? 'It came' : 'They came') : `${bank.length} of them came`
        const note = bank.length ? `${who} from your bank, which keeps ${them}. ORORA will leave ${them} out.` : null
        return proposal(title, transactionLines(rows), 'Remove', { note, removes: true })
      }
      case 'count_towards_goal': {
        const { t, goal, before } = transactionToCount(args as CountTowardsGoalInput, d)
        return goal
          ? proposal(`Count this towards ${goal.name}?`, [transactionLine(t)], 'Count it', { note: 'It isn’t added again: the transaction already here moves the goal.' })
          : proposal(`Stop counting this towards ${before?.name ?? 'the goal'}?`, [transactionLine(t)], 'Stop counting')
      }
      case 'remove_statement': {
        const statement = statementToRemove((args as { statementId: string }).statementId, d)
        return proposal('Remove this statement?', [`${statement.fileName} · ${formatDay(statement.from)} – ${formatDayYear(statement.to)}`], 'Remove statement', {
          note: statement.imported === 1 ? 'The transaction imported from it goes too.' : `The ${statement.imported} transactions imported from it go too.`,
          removes: true,
        })
      }
      case 'change_settings': {
        const changes = settingChanges(args as ChangeSettingsInput, settings)
        if (!changes.length) throw new ToolProblem('Those settings are already set that way.')
        const lines = changes.map((c) => `${c.label}: ${c.next} (now ${c.now})`)
        return proposal(changes.length === 1 ? 'Change this setting?' : 'Change these settings?', lines, 'Change')
      }
      default:
        return proposal('Make this change?', [], 'Go ahead')
    }
  } catch (error) {
    if (!(error instanceof ToolProblem)) throw error
    return proposal('This can’t be done', [], 'Dismiss', { problem: error.message })
  }
}
