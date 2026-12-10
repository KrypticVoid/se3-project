import { useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo, useRef } from 'react'
import {
  accountsAndSettings,
  appSettings,
  budgetsAndGoals,
  findTransactions,
  planDebtPayoff,
  recurringPayments,
  safeToSpend,
  spendingSummary,
  type AppSettings,
} from '~/lib/ai/answers'
import { checkAsShown } from '~/lib/ai/approved'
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
} from '~/lib/ai/changes'
import { budgetLine, proposalFor, settingChanges } from '~/lib/ai/proposals'
import {
  addTransactionTool,
  changeSettingsTool,
  countTowardsGoalTool,
  deleteBudgetTool,
  deleteGoalTool,
  findTransactionsTool,
  getAccountsAndSettingsTool,
  getBudgetsAndGoalsTool,
  getRecurringPaymentsTool,
  getSafeToSpendTool,
  getSpendingSummaryTool,
  openPageTool,
  planDebtPayoffTool,
  recategorizeTransactionsTool,
  refreshBankTool,
  removeStatementTool,
  removeTransactionsTool,
  saveBudgetTool,
  saveGoalTool,
  type AddTransactionInput,
  type ChangeSettingsInput,
  type CountTowardsGoalInput,
  type OpenPageInput,
  type RecategorizeTransactionsInput,
  type SaveBudgetInput,
  type SaveGoalInput,
} from '~/lib/ai/tools'
import { track } from '~/lib/analytics'
import { formatMoneyWholeOrCents, formatSignedMoney } from '~/lib/money'
import { readPreferences, setPreferences } from '~/lib/preferences'
import { CATEGORY_LABELS, type SpendingCategory } from '~/lib/spending/categories'
import { loadDashboard } from '~/lib/spending/client'
import type { Dashboard } from '~/lib/spending/insights'
import type { RemovedOwn } from '~/lib/spending/removal'
import type { Period } from '~/lib/spending/schema'
import { getThemePreference, setThemePreference } from '~/lib/theme'
import * as messages from '~/paraglide/messages.js'
import { useAiMode } from './useAiMode'
import { useQuickAdd } from './useQuickAdd'
import { useSafeAction } from './useSafeAction'
import { useSpending } from './useSpending'
import { useToast } from './useToast'

const STILL_LOADING = 'The data is still loading on this device. Try again in a moment.'

/** Where open_page goes, in words for the model's reply and the chat's "Opened" line. */
function pageName(input: OpenPageInput) {
  switch (input.page) {
    case 'transactions': {
      const { search } = input
      const category = input.category && CATEGORY_LABELS[input.category]
      if (search && category) return messages.ai_open_page_transactions_search_category({ search, category })
      if (search) return messages.ai_open_page_transactions_search({ search })
      if (category) return messages.ai_open_page_transactions_category({ category })
      return messages.ai_open_page_transactions()
    }
    case 'budgets':
      return messages.ai_open_page_budgets()
    case 'goals':
      return messages.ai_open_page_goals()
    case 'add_transaction':
      return messages.ai_open_page_add_transaction()
    case 'connect_bank':
      return messages.ai_open_page_connect_bank()
    case 'upload_statement':
      return messages.ai_open_page_upload_statement()
    case 'overview':
      return messages.ai_open_page_overview()
    case 'accounts':
      return messages.ai_open_page_accounts()
    case 'profile':
      return messages.ai_open_page_profile()
  }
}

/** Ask ORORA's tools, run in the browser on decrypted data; only each short answer goes to the model. */
export function useChatTools() {
  const spending = useSpending()
  const ai = useAiMode()
  const { notify } = useToast()
  const safely = useSafeAction()
  const { openQuickAdd } = useQuickAdd()
  const navigate = useNavigate()
  const latest = useRef({ spending, ai, notify, safely, openQuickAdd, navigate })
  useEffect(() => {
    latest.current = { spending, ai, notify, safely, openQuickAdd, navigate }
  }, [spending, ai, notify, safely, openQuickAdd, navigate])

  return useMemo(() => {
    let cachedFor: Dashboard | null = null
    const cache = new Map<Period, Promise<Dashboard>>()

    function currentDashboard(): Dashboard {
      const d = latest.current.spending.dashboard
      if (!d) throw new Error(STILL_LOADING)
      return d
    }

    function dashboardFor(period: Period): Promise<Dashboard> {
      const d = currentDashboard()
      if (d !== cachedFor) {
        cache.clear()
        cachedFor = d
      }
      if (period === d.period) return Promise.resolve(d)
      const { user, meta } = latest.current.spending
      if (!meta) throw new Error(STILL_LOADING)
      let pending = cache.get(period)
      if (!pending) {
        pending = loadDashboard(user.id, period, meta).then((loaded) => loaded.dashboard)
        pending.catch(() => cache.delete(period))
        cache.set(period, pending)
      }
      return pending
    }

    const currentSettings = () => appSettings(getThemePreference(), readPreferences(), latest.current.ai.choices)

    /** From what's stored now, which already holds a change just made, before the page has caught up. */
    async function storedDashboard(): Promise<Dashboard> {
      const { user, meta, dashboard } = latest.current.spending
      if (!dashboard || !meta) throw new Error(STILL_LOADING)
      return (await loadDashboard(user.id, dashboard.period, meta)).dashboard
    }

    // Approved changes can arrive together; they're made one at a time.
    let queue: Promise<unknown> = Promise.resolve()

    /** A change the customer approved, made only if it's still the one their card showed. */
    function change<I, R>(toolName: string, make: (input: I, d: Dashboard) => R | Promise<R>) {
      return (input: I, context?: { toolCallId?: string }): Promise<R> => {
        const run = queue.then(async () => {
          const d = await storedDashboard()
          checkAsShown(context?.toolCallId, proposalFor(toolName, input, d, currentSettings()))
          return make(input, d)
        })
        queue = run.catch(() => undefined)
        return run
      }
    }

    /** Says what changed and offers Undo, like the app's own buttons. */
    function savedWithUndo(summary: string, undo: () => Promise<unknown>) {
      const { notify, safely } = latest.current
      notify({ message: summary, action: { label: messages.common_undo(), onClick: () => void safely(undo) } })
      return { saved: true, summary }
    }

    const actions = () => latest.current.spending

    return [
      getSpendingSummaryTool.client(async ({ period }) => spendingSummary(await dashboardFor(period))),
      getBudgetsAndGoalsTool.client(() => budgetsAndGoals(currentDashboard())),
      getRecurringPaymentsTool.client(() => recurringPayments(currentDashboard())),
      findTransactionsTool.client(async (query) => {
        const year = await dashboardFor('12m')
        return findTransactions(year.transactions, year.accounts, query, year.goals)
      }),
      getAccountsAndSettingsTool.client(() => accountsAndSettings(currentDashboard(), currentSettings())),
      getSafeToSpendTool.client((input) => safeToSpend(currentDashboard(), input)),
      planDebtPayoffTool.client((input) => planDebtPayoff(currentDashboard(), input)),

      saveBudgetTool.client(
        change(saveBudgetTool.name, async (input: SaveBudgetInput, d) => {
          const { budget, before } = budgetToSave(input, d)
          await actions().changeBudgets({ op: 'upsert', items: [budget] })
        track('budget_saved', { operation: before ? 'updated' : 'created', period_type: budget.period.kind })
        const summary = before ? messages.ai_toast_budget_changed({ budget: budgetLine(budget) }) : messages.ai_toast_budget_set({ budget: budgetLine(budget) })
        return savedWithUndo(summary, () =>
            actions().changeBudgets(before ? { op: 'upsert', items: [before] } : { op: 'remove', ids: [budget.id] }),
          )
        }),
      ),
      deleteBudgetTool.client(
        change(deleteBudgetTool.name, async ({ budgetId }: { budgetId: string }, d) => {
          const budget = budgetToDelete(budgetId, d)
          await actions().changeBudgets({ op: 'remove', ids: [budget.id] })
          return savedWithUndo(messages.ai_toast_budget_deleted({ budget: budgetLine(budget) }), () => actions().changeBudgets({ op: 'upsert', items: [budget] }))
        }),
      ),
      saveGoalTool.client(
        change(saveGoalTool.name, async (input: SaveGoalInput, d) => {
          const { goal, before, amount } = goalToSave(input, d)
          await actions().changeGoals({ op: 'upsert', items: [goal] })
          track('goal_saved', { operation: before ? 'updated' : 'created', goal_type: goal.kind, has_due_date: Boolean(goal.dueDate) })
          const inputs = { goal: goal.name, amount: formatMoneyWholeOrCents(amount) }
          let summary: string
          if (before) summary = goal.kind === 'debt' ? messages.ai_toast_debt_saved(inputs) : messages.ai_toast_goal_saved(inputs)
          else summary = goal.kind === 'debt' ? messages.ai_toast_debt_tracked(inputs) : messages.ai_toast_goal_started(inputs)
          return savedWithUndo(summary, () =>
            actions().changeGoals(before ? { op: 'upsert', items: [before] } : { op: 'remove', ids: [goal.id] }),
          )
        }),
      ),
      deleteGoalTool.client(
        change(deleteGoalTool.name, async ({ goalId }: { goalId: string }, d) => {
          const goal = goalToDelete(goalId, d)
          // Deleting a goal drops its links too; Undo puts them back in the same save.
          const links = d.goalLinks
          await actions().changeGoals({ op: 'remove', ids: [goal.id] })
          return savedWithUndo(messages.ai_toast_goal_deleted({ goal: goal.name }), () => actions().restoreGoal(goal, links))
        }),
      ),
      addTransactionTool.client(
        change(addTransactionTool.name, async (input: AddTransactionInput, d) => {
          const t = transactionToAdd(input, d)
          await actions().addTransaction(t)
          track('transaction_added', { transaction_type: input.type, has_goal: Boolean(t.goalId) })
          return savedWithUndo(messages.ai_toast_transaction_added({ merchant: t.merchant, amount: formatSignedMoney(t.amount), date: t.date }), () => actions().removeTransaction(t.id))
        }),
      ),
      recategorizeTransactionsTool.client(
        change(recategorizeTransactionsTool.name, async (input: RecategorizeTransactionsInput, d) => {
          const { rows, category, skipped } = transactionsToRecategorize(input, d)
          const changes = Object.fromEntries(rows.map((t) => [t.id, category]))
          // Each goes back to exactly what it was: the customer's own choice, or the bank's.
          const before = Object.fromEntries(rows.map((t): [string, SpendingCategory | null] => [t.id, t.recategorized ? (t.category as SpendingCategory) : null]))
          await actions().recategorizeMany(changes)
          track('transaction_recategorized')
          const moved = category ? messages.ai_toast_moved({ count: rows.length, category: CATEGORY_LABELS[category] }) : messages.ai_toast_moved_bank({ count: rows.length })
          const summary = skipped ? `${moved} ${messages.ai_toast_moved_skipped({ count: skipped })}` : moved
          return savedWithUndo(summary, () => actions().recategorizeMany(before))
        }),
      ),
      removeTransactionsTool.client(
        change(removeTransactionsTool.name, async ({ transactionIds }: { transactionIds: string[] }, d) => {
          const { own, bank } = transactionsToRemove(transactionIds, d)
          let removed: RemovedOwn = { rows: [], statements: [] }
          if (own.length) removed = await actions().removeOwnTransactions(own.map((t) => t.id))
          if (bank.length) await actions().hideTransactions(bank.map((t) => ({ id: t.id, accountId: t.accountId, date: t.date })))
          for (const t of [...own, ...bank]) track('transaction_deleted', { source: t.source ?? 'bank' })
          const removedLine = messages.ai_toast_removed({ count: own.length + bank.length })
          const summary = bank.length ? `${removedLine} ${messages.ai_toast_removed_bank_kept()}` : removedLine
          return savedWithUndo(summary, async () => {
            if (removed.rows.length) await actions().restoreOwnTransactions(removed)
            if (bank.length) await actions().unhideTransactions(bank.map((t) => t.id))
          })
        }),
      ),
      countTowardsGoalTool.client(
        change(countTowardsGoalTool.name, async (input: CountTowardsGoalInput, d) => {
          const { t, goal, before } = transactionToCount(input, d)
          if (goal) {
            await actions().linkToGoal(t.id, goal.id)
            track('goal_linked', { source: t.source ?? 'bank' })
            return savedWithUndo(messages.ai_toast_counted({ merchant: t.merchant, amount: formatSignedMoney(t.amount), goal: goal.name }), () => actions().unlinkFromGoal(t.id))
          }
          await actions().unlinkFromGoal(t.id)
          const summary = before ? messages.ai_toast_uncounted({ merchant: t.merchant, goal: before.name }) : messages.ai_toast_uncounted_unnamed({ merchant: t.merchant })
          return savedWithUndo(summary, () =>
            before ? actions().linkToGoal(t.id, before.id) : Promise.resolve(),
          )
        }),
      ),
      removeStatementTool.client(
        change(removeStatementTool.name, async ({ statementId }: { statementId: string }, d) => {
          const statement = statementToRemove(statementId, d)
          const removed = await actions().removeStatement(statement.id)
          return savedWithUndo(messages.ai_toast_statement_removed({ file: statement.fileName, count: removed?.rows.length ?? statement.imported }), () =>
            removed ? actions().importStatement(removed.statement, removed.rows) : Promise.resolve(),
          )
        }),
      ),
      changeSettingsTool.client(
        change(changeSettingsTool.name, (input: ChangeSettingsInput) => {
          const before = currentSettings()
          const changes = settingChanges(input, before)
          if (!changes.length) throw new ToolProblem(messages.ai_problem_settings_unchanged())
          const { ai } = latest.current
          const apply = (s: Partial<AppSettings>) => {
            if (s.theme) setThemePreference(s.theme)
            const prefs: Parameters<typeof setPreferences>[0] = {}
            if (s.defaultPeriod) prefs.defaultPeriod = s.defaultPeriod
            if (s.addShortcut !== undefined) prefs.shortcuts = s.addShortcut
            if (Object.keys(prefs).length) setPreferences(prefs)
            if (s.overviewRead !== undefined) ai.setRead(s.overviewRead, 'ask')
            if (s.sortStatementsWithAi !== undefined) ai.setSort(s.sortStatementsWithAi, 'ask')
          }
          // Undo puts back only what this changed, so anything changed since stays.
          const keys = (Object.keys(input) as (keyof AppSettings)[]).filter((key) => input[key] !== undefined && input[key] !== before[key])
          const undo: Partial<AppSettings> = Object.fromEntries(keys.map((key) => [key, before[key]]))
          apply(input)
          const list = changes.map((c) => messages.ai_toast_setting_change({ setting: c.label, value: c.next })).join('; ')
          return savedWithUndo(messages.ai_toast_settings_changed({ changes: list }), async () => apply(undo))
        }),
      ),

      openPageTool.client((input) => {
        const { navigate, openQuickAdd } = latest.current
        const keep = (prev: { period?: Period }) => ({ period: input.period ?? prev.period })
        switch (input.page) {
          case 'overview':
            void navigate({ to: '/dashboard', search: keep })
            break
          case 'transactions':
            void navigate({ to: '/dashboard/transactions', search: (prev) => ({ ...keep(prev), q: input.search, category: input.category }) })
            break
          case 'budgets':
          case 'goals':
            void navigate({ to: '/dashboard/budgets', search: (prev) => ({ ...keep(prev), view: input.page as 'budgets' | 'goals', id: input.itemId }) })
            break
          case 'accounts':
            void navigate({ to: '/dashboard/accounts', search: keep })
            break
          case 'connect_bank':
            void navigate({ to: '/dashboard/accounts', search: (prev) => ({ ...keep(prev), connect: 1 as const }) })
            break
          case 'upload_statement':
            void navigate({ to: '/dashboard/accounts', search: (prev) => ({ ...keep(prev), upload: 1 as const }) })
            break
          case 'profile':
            void navigate({ to: '/dashboard/profile', search: (prev) => ({ ...keep(prev), view: input.profileSection }) })
            break
          case 'add_transaction':
            openQuickAdd()
            break
        }
        return { opened: pageName(input) }
      }),
      refreshBankTool.client(() => {
        actions().sync()
        return { saved: true, summary: 'Asked the banks for the latest. The app updates by itself in a moment.' }
      }),
    ] as const
  }, [])
}
