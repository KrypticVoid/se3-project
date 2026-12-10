import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { adoptAiChoices } from '~/lib/ai/mode-sync'
import type { User } from '~/lib/auth'
import { syncBackup } from '~/lib/spending/backup'
import { syncMessage } from '~/lib/spending/sync-message'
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
  recategorizeMany,
  removeOwnTransactions,
  removeStatement as removeStatementTransactions,
  removeTransaction as removeManualTransaction,
  restoreGoal,
  restoreOwnTransactions,
  syncVault,
  unhideTransactions,
  unlinkFromGoal,
  VaultUnreadableError,
  type LoadedDashboard,
} from '~/lib/spending/client'
import type { Period } from '~/lib/spending/schema'
import { vaultDb } from '~/lib/vault-db'
import * as messages from '~/paraglide/messages.js'
import { SpendingContext, type BackupStatus, type SpendingState } from './spending-context'

// How often returning to the app, or rebuilding the dashboard, checks the backup for other devices' changes.
const BACKUP_CHECK_MS = 60_000

const messageFor = (error: unknown) =>
  error instanceof Error && error.message ? error.message : messages.shell_load_error_fallback()

/** Owns the decrypted dashboard, in memory only; the last one stays on screen while the next loads. */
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
  const backupCheck = useRef<{ at: number; changed: Promise<boolean> } | null>(null)

  // Never rejects: a failure leaves this device's copies on screen.
  const checkBackup = useCallback((): Promise<boolean> => {
    const show = (backup: BackupStatus) => setState((current) => (current.backup === backup ? current : { ...current, backup }))
    const changed = syncBackup(user.id).then(
      (result) => {
        show(result.enabled ? 'on' : 'off')
        // AI mode follows the account too (never rejects).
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
      setState((current) => ({ ...current, activity: force || !current.meta ? 'syncing' : 'building', error: null }))
      // Catch up when due or when this device's copy is gone; otherwise build after one under way.
      const due = force || backupDue() || !(await vaultDb.getMeta(user.id))
      const caughtUp = due ? checkBackup() : backupCheck.current?.changed
      const vault = await ensureVault(user.id, force)
      let meta = vault.meta
      let syncError = vault.syncError ? syncMessage(vault.syncError) : null
      await caughtUp
      if (cancelled) return
      setState((current) => ({ ...current, meta, activity: 'building' }))
      let loaded: LoadedDashboard
      try {
        loaded = await loadDashboard(user.id, period, meta)
      } catch (error) {
        if (!(error instanceof VaultUnreadableError)) throw error
        // The bank data was sealed under a key the server no longer has: fetch it again.
        if (!cancelled) setState((current) => ({ ...current, activity: 'syncing' }))
        meta = await syncVault(user.id)
        syncError = null
        loaded = await loadDashboard(user.id, period, meta)
      }
      if (!cancelled) {
        setState((current) => ({ ...current, dashboard: loaded.dashboard, lost: loaded.lost, meta, activity: null, error: null, syncError }))
      }
    }

    run().catch((error: unknown) => {
      if (!cancelled) setState((current) => ({ ...current, activity: null, error: messageFor(error) }))
    })
    return () => {
      cancelled = true
    }
  }, [user.id, period, nonce, checkBackup])

  const reload = useCallback(() => setNonce((previous) => previous + 1), [])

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

  // Every write rebuilds the dashboard; what the write returns is passed on, for Undo.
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
      restoreGoal: thenReload(restoreGoal),
      recategorize: thenReload(recategorizeTransaction),
      recategorizeMany: thenReload(recategorizeMany),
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
