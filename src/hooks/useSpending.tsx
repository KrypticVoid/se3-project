import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { User } from '~/lib/auth'
import {
  addTransaction as addManualTransaction,
  changeBudgetList,
  changeGoalList,
  ensureVault,
  importStatement as importStatementTransactions,
  loadDashboard,
  recategorize as recategorizeTransaction,
  removeStatement as removeStatementTransactions,
  removeTransaction as removeManualTransaction,
  syncVault,
  VaultUnreadableError,
  type LoadedDashboard,
} from '~/lib/spending/client'
import type { SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import type { Budget, Goal, Period, Statement, Transaction } from '~/lib/spending/schema'
import type { VaultMeta } from '~/lib/vault-db'

/** What the dashboard is doing right now, for status text. */
export type Activity = 'syncing' | 'building' | null

type SpendingState = {
  dashboard: Dashboard | null
  meta: VaultMeta | null
  activity: Activity
  error: string | null
  /** Saved settings that couldn't be opened this time (left out rather than failing the whole dashboard). */
  lost: string[]
}

type Change<T> = { op: 'upsert'; items: T[] } | { op: 'remove'; ids: string[] }

type SpendingContextValue = SpendingState & {
  user: User
  period: Period
  /** Pull fresh data from the bank now. */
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

const SpendingContext = createContext<SpendingContextValue | null>(null)

const messageFor = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'Something went wrong while loading your spending.'

/**
 * Owns the decrypted dashboard for the signed-in customer. It lives in memory
 * only and is dropped when the dashboard unmounts (e.g. on sign-out).
 * While a new period loads, the previous dashboard stays on screen.
 */
export function SpendingProvider({ user, period, children }: { user: User; period: Period; children: ReactNode }) {
  const [state, setState] = useState<SpendingState>({ dashboard: null, meta: null, activity: 'syncing', error: null, lost: [] })
  const [nonce, setNonce] = useState(0)
  const forceSync = useRef(false)

  useEffect(() => {
    let cancelled = false
    const force = forceSync.current
    forceSync.current = false

    async function run() {
      setState((s) => ({ ...s, activity: force || !s.meta ? 'syncing' : 'building', error: null }))
      let meta = await ensureVault(user.id, force)
      if (cancelled) return
      setState((s) => ({ ...s, meta, activity: 'building' }))
      let loaded: LoadedDashboard
      try {
        loaded = await loadDashboard(user.id, period, meta)
      } catch (error) {
        if (!(error instanceof VaultUnreadableError)) throw error
        // The bank data was sealed under a key the server no longer has: fetch it again.
        if (!cancelled) setState((s) => ({ ...s, activity: 'syncing' }))
        meta = await syncVault(user.id)
        loaded = await loadDashboard(user.id, period, meta)
      }
      if (!cancelled) setState({ dashboard: loaded.dashboard, lost: loaded.lost, meta, activity: null, error: null })
    }

    run().catch((error: unknown) => {
      if (!cancelled) setState((s) => ({ ...s, activity: null, error: messageFor(error) }))
    })
    return () => {
      cancelled = true
    }
  }, [user.id, period, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])

  const sync = useCallback(() => {
    forceSync.current = true
    reload()
  }, [reload])

  /** Every mutation: write, then rebuild the dashboard from what's now stored. */
  const thenReload = useCallback(
    <A extends unknown[]>(write: (userId: string, ...args: A) => Promise<void>) =>
      async (...args: A) => {
        await write(user.id, ...args)
        reload()
      },
    [user.id, reload],
  )

  const actions = useMemo(
    () => ({
      sync,
      retry: reload,
      changeBudgets: thenReload(changeBudgetList),
      changeGoals: thenReload(changeGoalList),
      recategorize: thenReload(recategorizeTransaction),
      addTransaction: thenReload(addManualTransaction),
      removeTransaction: thenReload(removeManualTransaction),
      importStatement: thenReload(importStatementTransactions),
      removeStatement: thenReload(removeStatementTransactions),
    }),
    [sync, reload, thenReload],
  )

  const value = useMemo(() => ({ ...state, ...actions, user, period }), [state, actions, user, period])

  return <SpendingContext.Provider value={value}>{children}</SpendingContext.Provider>
}

export function useSpending() {
  const context = useContext(SpendingContext)
  if (!context) throw new Error('useSpending must be used inside <SpendingProvider>')
  return context
}

/** The dashboard, for components that only render once it has loaded. */
export function useDashboard(): Dashboard {
  const { dashboard } = useSpending()
  if (!dashboard) throw new Error('useDashboard called before the dashboard loaded')
  return dashboard
}
