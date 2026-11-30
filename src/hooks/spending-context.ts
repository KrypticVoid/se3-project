// Only the context lives here. Editing the provider's file during development
// hot-reloads that file, and a context created there would be re-created with
// it, leaving components that already re-rendered looking for a provider that
// isn't on the page. In its own module the context object never changes.
import { createContext } from 'react'
import type { User } from '~/lib/auth'
import type { SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import type { Budget, Goal, Period, Statement, Transaction } from '~/lib/spending/schema'
import type { VaultMeta } from '~/lib/vault-db'

/** What the dashboard is doing right now, for status text. */
export type Activity = 'syncing' | 'building' | null

/**
 * The account's backup of budgets, goals and the rest: up to date, not kept
 * (the demo account), or not reachable on the last try (this device's copies
 * are shown). Null until the first check.
 */
export type BackupStatus = 'on' | 'off' | 'unreachable' | null

export type SpendingState = {
  dashboard: Dashboard | null
  meta: VaultMeta | null
  activity: Activity
  error: string | null
  /** Saved settings that couldn't be opened this time (left out rather than failing the whole dashboard). */
  lost: string[]
  backup: BackupStatus
}

type Change<T> = { op: 'upsert'; items: T[] } | { op: 'remove'; ids: string[] }

export type SpendingContextValue = SpendingState & {
  user: User
  period: Period
  /** Pull fresh data from the bank, and catch up with the backup, now. */
  sync: () => void
  retry: () => void
  /** Add, update or remove budgets by id. */
  changeBudgets: (change: Change<Budget>) => Promise<void>
  changeGoals: (change: Change<Goal>) => Promise<void>
  recategorize: (transactionId: string, category: SpendingCategory | null) => Promise<void>
  /** Add a hand-entered transaction; budgets and goals update when the dashboard reloads. */
  addTransaction: (transaction: Transaction) => Promise<void>
  removeTransaction: (transactionId: string) => Promise<void>
  importStatement: (statement: Statement, transactions: Transaction[]) => Promise<void>
  removeStatement: (statementId: string) => Promise<void>
}

export const SpendingContext = createContext<SpendingContextValue | null>(null)
