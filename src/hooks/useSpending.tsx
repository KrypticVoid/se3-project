import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { adoptAiChoices } from '~/lib/ai/mode-sync'
import type { User } from '~/lib/auth'
import { syncBackup } from '~/lib/spending/backup'
import {
  addTransaction as addManualTransaction,
  changeBudgetList,
  changeGoalList,
  ensureVault,
  forgetHiddenAccounts,
  hideTransactions,
  importStatement as importStatementTransactions,
  linkToGoal,
  loadDashboard,
  recategorize as recategorizeTransaction,
  removeOwnTransactions,
  removeStatement as removeStatementTransactions,
  removeTransaction as removeManualTransaction,
  restoreOwnTransactions,
  syncVault,
  unhideTransactions,
  unlinkFromGoal,
  VaultUnreadableError,
  type LoadedDashboard,
} from '~/lib/spending/client'
import type { Dashboard } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'
import { vaultDb } from '~/lib/vault-db'
import { SpendingContext, type BackupStatus, type SpendingState } from './spending-context'

export type { Activity, BackupStatus } from './spending-context'

/** How often coming back to the app, or rebuilding the dashboard, checks the backup for changes from other devices. */
const BACKUP_CHECK_MS = 60_000

const messageFor = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'Something went wrong while loading your spending.'

/** Shown beside the dashboard when the bank couldn't be reached; everything else still works. */
const SYNC_FAILED = 'Couldn’t reach your bank just now. Showing what’s on this device.'

/**
 * Owns the decrypted dashboard for the signed-in customer. It lives in memory
 * only and is dropped when the dashboard unmounts (e.g. on sign-out).
 * While a new period loads, the previous dashboard stays on screen.
 */
export function SpendingProvider({ user, period, children }: { user: User; period: Period; children: ReactNode }) {
  const [state, setState] = useState<SpendingState>({
    dashboard: null,
    meta: null,
    activity: 'syncing',
    error: null,
    lost: [],
    backup: null,
    syncError: null,
  })
  const [nonce, setNonce] = useState(0)
  const forceSync = useRef(false)
  /** The latest catch-up with the backup: when it started, and whether it changed anything here. */
  const backupCheck = useRef<{ at: number; changed: Promise<boolean> } | null>(null)

  /** Catch up with the account's backup. A failure leaves this device's copies on screen. Never rejects. */
  const checkBackup = useCallback((): Promise<boolean> => {
    const show = (backup: BackupStatus) => setState((s) => (s.backup === backup ? s : { ...s, backup }))
    const changed = syncBackup(user.id).then(
      (result) => {
        show(result.enabled ? 'on' : 'off')
        // AI mode follows the account too: take a newer choice from another device (never rejects).
        void adoptAiChoices(user.id)
        return result.changed
      },
      (error: unknown) => {
        console.warn('[backup] catching up failed; showing this device’s copies', error)
        show('unreachable')
        return false
      },
    )
    backupCheck.current = { at: Date.now(), changed }
    return changed
  }, [user.id])

  const backupDue = () => !backupCheck.current || Date.now() - backupCheck.current.at > BACKUP_CHECK_MS

  useEffect(() => {
    let cancelled = false
    const force = forceSync.current
    forceSync.current = false

    async function run() {
      setState((s) => ({ ...s, activity: force || !s.meta ? 'syncing' : 'building', error: null }))
      // On opening, on "Sync now", now and then, and whenever this device's copy was removed;
      // otherwise wait for a catch-up already under way, so the dashboard is built after it.
      const due = force || backupDue() || !(await vaultDb.getMeta(user.id))
      const caughtUp = due ? checkBackup() : backupCheck.current?.changed
      const vault = await ensureVault(user.id, force)
      let meta = vault.meta
      let syncError = vault.syncError ? SYNC_FAILED : null
      await caughtUp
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
        syncError = null
        loaded = await loadDashboard(user.id, period, meta)
      }
      if (!cancelled) {
        setState((s) => ({ ...s, dashboard: loaded.dashboard, lost: loaded.lost, meta, activity: null, error: null, syncError }))
      }
    }

    run().catch((error: unknown) => {
      if (!cancelled) setState((s) => ({ ...s, activity: null, error: messageFor(error) }))
    })
    return () => {
      cancelled = true
    }
  }, [user.id, period, nonce, checkBackup])

  const reload = useCallback(() => setNonce((n) => n + 1), [])

  // Coming back to the app: pick up what was changed on another device meanwhile.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !backupDue()) return
      void checkBackup().then((changed) => {
        if (changed) reload()
      })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [checkBackup, reload])

  const sync = useCallback(() => {
    forceSync.current = true
    reload()
  }, [reload])

  /** Every mutation: write, then rebuild the dashboard from what's now stored. Whatever the write returns is passed on (for Undo). */
  const thenReload = useCallback(
    <A extends unknown[], R>(write: (userId: string, ...args: A) => Promise<R>) =>
      async (...args: A): Promise<R> => {
        const out = await write(user.id, ...args)
        reload()
        return out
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
      removeOwnTransactions: thenReload(removeOwnTransactions),
      restoreOwnTransactions: thenReload(restoreOwnTransactions),
      hideTransactions: thenReload(hideTransactions),
      unhideTransactions: thenReload(unhideTransactions),
      forgetHiddenAccounts: thenReload(forgetHiddenAccounts),
      linkToGoal: thenReload(linkToGoal),
      unlinkFromGoal: thenReload(unlinkFromGoal),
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
