// In its own module, so hot-reloading the provider never re-creates the context object.
import { createContext } from 'react'
import type { User } from '~/lib/auth'
import type { SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import type { RemovedOwn, RemovedStatement } from '~/lib/spending/removal'
import type { Budget, Goal, GoalLinks, Period, Statement, Transaction } from '~/lib/spending/schema'
import type { VaultMeta } from '~/lib/vault-db'

export type Activity = 'syncing' | 'building' | null

/** The account's backup: up to date, not kept (the demo), or unreachable last time; null until checked. */
export type BackupStatus = 'on' | 'off' | 'unreachable' | null

export type SpendingState = {
  dashboard: Dashboard | null
  meta: VaultMeta | null
  activity: Activity
  error: string | null
  /** Saved settings that couldn't be opened, left out rather than failing the whole dashboard. */
  lost: string[]
  backup: BackupStatus
  /** The bank couldn't be reached on the last load; the dashboard still shows from this device. */
  syncError: string | null
}

type Change<T> = { op: 'upsert'; items: T[] } | { op: 'remove'; ids: string[] }

export type SpendingContextValue = SpendingState & {
  user: User
  period: Period
  /** Pulls fresh data from the bank and catches up with the backup now. */
  sync: () => void
  retry: () => void
  changeBudgets: (change: Change<Budget>) => Promise<void>
  changeGoals: (change: Change<Goal>) => Promise<void>
  /** Undo for removing a goal: puts back the goal and those of `links` that pointed at it. */
  restoreGoal: (goal: Goal, links: GoalLinks) => Promise<void>
  recategorize: (transactionId: string, category: SpendingCategory | null) => Promise<void>
  recategorizeMany: (changes: Record<string, SpendingCategory | null>) => Promise<void>
  addTransaction: (transaction: Transaction) => Promise<void>
  /** The undo for adding one; removing from the list is removeOwnTransactions (it keeps statements counted). */
  removeTransaction: (transactionId: string) => Promise<void>
  importStatement: (statement: Statement, transactions: Transaction[]) => Promise<void>
  /** Resolves with what was removed, for Undo through importStatement, or null if it was already gone. */
  removeStatement: (statementId: string) => Promise<RemovedStatement | null>
  /** Removes transactions the customer added or imported; resolves with what Undo needs. */
  removeOwnTransactions: (ids: string[]) => Promise<RemovedOwn>
  restoreOwnTransactions: (removed: RemovedOwn) => Promise<void>
  /** The bank keeps these, so ORORA keeps them out by id. */
  hideTransactions: (rows: Pick<Transaction, 'id' | 'accountId' | 'date'>[]) => Promise<void>
  unhideTransactions: (ids: string[]) => Promise<void>
  /** Forgets removals on accounts that stopped syncing, so reconnecting brings everything back. */
  forgetHiddenAccounts: (accountIds: string[]) => Promise<void>
  /** Counts a transaction towards a goal; rejects with GoalLinkError when it counts towards another. */
  linkToGoal: (transactionId: string, goalId: string) => Promise<void>
  unlinkFromGoal: (transactionId: string) => Promise<void>
}

export const SpendingContext = createContext<SpendingContextValue | null>(null)
