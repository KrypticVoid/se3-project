import { useEffect, useState, useSyncExternalStore } from 'react'
import { Icon } from '~/components/ui/Icon'
import Illustration from '~/components/ui/Illustration'
import { useToast } from '~/components/ui/Toast'
import { useSpending } from '~/hooks/useSpending'
import { analyticsStore, chooseAnalytics, track } from '~/lib/analytics'
import { formatDayYear, formatRelativeTime, todayIso } from '~/lib/dates'
import { formatCount } from '~/lib/money'
import { exportCsv } from '~/lib/spending/client'
import { vaultDb, type VaultMeta } from '~/lib/vault-db'
import { Section, SwitchRow } from './parts'
import { errorText } from './views'

const PROTECTION = [
  'Encrypted in this browser with AES-256-GCM before it’s stored or backed up',
  'Only your password or recovery code can unlock it; ORORA’s server keeps the backup but never sees them, your key or your data',
  'Each record is bound to your account and slot, so it can’t be swapped or altered unnoticed',
]

/**
 * What's stored, on this device and in the account's backup: one sentence
 * and how it stands, with how it's protected a tap away, the analytics
 * choice, and ways to refresh, export or remove it.
 */
export function DataSection({ className }: { className?: string }) {
  const { sync, activity, backup, user } = useSpending()
  const userId = user.id
  const backedUp = !user.demo
  const { notify } = useToast()
  const [state, setState] = useState<{ meta: VaultMeta | undefined; bytes: number } | null>(null)
  const [busy, setBusy] = useState<'export' | 'clear' | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function refresh() {
    try {
      const [meta, bytes] = await Promise.all([vaultDb.getMeta(userId), vaultDb.size(userId)])
      setState({ meta, bytes })
    } catch (e) {
      setError(errorText(e))
    }
  }

  useEffect(() => {
    if (activity === null) void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, activity])

  async function download() {
    setBusy('export')
    setError(null)
    try {
      const { csv, count } = await exportCsv(userId)
      const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `orora-transactions-${todayIso()}.csv`
      link.click()
      track('data_exported')
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      notify({ message: `Exported ${formatCount(count)} transactions` })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  async function clear() {
    setBusy('clear')
    setError(null)
    try {
      await vaultDb.clear(userId)
      setConfirming(false)
      await refresh()
      notify({
        message: backedUp
          ? 'Removed from this device. It comes back from your bank and your backup next time.'
          : 'Removed from this device. Bank data will sync again next time.',
      })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const meta = state?.meta
  const backupText = !backedUp ? 'Backup is off for the demo' : backup === 'on' ? 'Backup up to date' : backup === 'unreachable' ? 'Backup not reachable just now' : 'Checking the backup…'
  return (
    <Section id="data-title" title="Your data" className={className} action={<Illustration name="padlock" className="-my-2 w-12 shrink-0" />}>
      <p className="mt-1 text-[0.9375rem] leading-relaxed text-foreground-secondary">
        {backedUp
          ? 'Encrypted on this device so the app opens fast. Your budgets, goals, changes and added transactions are also backed up to your account, sealed the same way.'
          : 'Encrypted on this device so the app opens fast. The demo account isn’t backed up, so changes stay here.'}
      </p>
      <ul className="mt-3 flex flex-col gap-1 text-sm text-foreground-muted">
        <li className="flex items-center gap-2">
          <Icon name="refresh" className="size-3.5 shrink-0" />
          {meta ? `Last synced ${formatRelativeTime(meta.syncedAt)}` : state ? 'Not synced yet' : 'Checking…'}
        </li>
        <li className="flex items-center gap-2">
          <Icon name="lock" className="size-3.5 shrink-0 text-success" />
          {backupText}
        </li>
      </ul>

      <details className="group mt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-foreground-secondary hover:text-ink [&::-webkit-details-marker]:hidden">
          <Icon name="chevron-right" className="size-4 transition-transform group-open:rotate-90" />
          How it’s protected
        </summary>
        <ul className="flex flex-col gap-1.5 pb-1 pl-5.5 text-sm text-foreground-secondary">
          {PROTECTION.map((point) => (
            <li key={point} className="flex gap-2">
              <Icon name="shield" className="mt-0.5 size-4 shrink-0 text-success-text" />
              {point}
            </li>
          ))}
        </ul>
        {state && (
          <p className="mt-2 pl-5.5 text-xs text-foreground-muted">
            {meta ? `${formatCount(meta.transactions)} bank transactions from ${formatDayYear(meta.historyFrom)} · ` : ''}
            {formatCount(Math.ceil(state.bytes / 1024))} KB encrypted on this device
          </p>
        )}
      </details>

      <AnalyticsRow />
      {error && <p className="mt-2 text-sm text-danger-text">{error}</p>}

      <div className="mt-4 flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={sync} disabled={activity !== null} className="btn btn-secondary px-3 text-sm">
            <Icon name="refresh" className={`size-4 ${activity === 'syncing' ? 'animate-spin' : ''}`} />
            {activity === 'syncing' ? 'Syncing…' : 'Sync now'}
          </button>
          <button type="button" onClick={() => void download()} disabled={busy !== null} className="btn btn-secondary px-3 text-sm">
            <Icon name="download" className="size-4" />
            {busy === 'export' ? 'Preparing…' : 'Export CSV'}
          </button>
          {!confirming && (
            <button type="button" onClick={() => setConfirming(true)} disabled={busy !== null} className="btn btn-ghost px-3 text-sm">
              <Icon name="trash" className="size-4" />
              Remove from device
            </button>
          )}
        </div>
        {confirming && (
          <div className="rounded-control border border-danger/30 bg-danger-soft p-3 text-sm text-danger-text">
            <p className="font-medium">Remove everything stored in this browser?</p>
            <p className="mt-1">
              {backedUp
                ? 'Your bank data and your backup stay with your account: both come back the next time you open ORORA here.'
                : 'Bank data syncs again, but transactions you added or imported, budgets, goals and category changes can’t be recovered. Export a CSV first if you want a copy.'}
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => void clear()} disabled={busy !== null} className="btn btn-danger px-3 text-sm">
                {busy === 'clear' ? 'Removing…' : 'Remove data'}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost px-3 text-sm">
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </Section>
  )
}

/** The usage analytics choice (src/lib/analytics.ts), as a switch. Hidden when analytics is off for this site. */
function AnalyticsRow() {
  const { available, consent } = useSyncExternalStore(analyticsStore.subscribe, analyticsStore.getSnapshot, analyticsStore.getServerSnapshot)
  if (!available) return null
  return (
    <SwitchRow
      className="mt-1"
      title="Usage analytics"
      detail="Count which features you use, with PostHog. Never your transactions, amounts, balances or searches."
      checked={consent === 'allowed'}
      onChange={(on) => chooseAnalytics(on ? 'allowed' : 'declined')}
    />
  )
}
