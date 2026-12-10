import { useEffect, useState } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Illustration } from '~/components/ui/Illustration'
import { useSpending } from '~/hooks/useSpending'
import { useToast } from '~/hooks/useToast'
import { track } from '~/lib/analytics'
import { formatDayYear, formatRelativeTime, todayIso } from '~/lib/dates'
import { errorText } from '~/lib/error-text'
import { formatCount } from '~/lib/money'
import { exportCsv } from '~/lib/spending/client'
import { vaultDb, type VaultMeta } from '~/lib/vault-db'
import * as messages from '~/paraglide/messages.js'
import { AnalyticsRow } from './AnalyticsRow'
import { ProfileSection } from './ProfileSection'

const PROTECTION = {
  encrypted: messages.profile_data_protection_encrypted,
  unlock: messages.profile_data_protection_unlock,
  bound: messages.profile_data_protection_bound,
}

/** What's stored, how it's protected, and ways to sync, export or remove it. */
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
    } catch (failure) {
      setError(errorText(failure))
    }
  }

  useEffect(() => {
    if (activity === null) void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run per account and sync, not per render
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
      notify({ message: messages.profile_data_exported({ count, shown: formatCount(count) }) })
    } catch (failure) {
      setError(errorText(failure))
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
        message: backedUp ? messages.profile_data_removed_backed_up() : messages.profile_data_removed_demo(),
      })
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(null)
    }
  }

  const meta = state?.meta
  const backupText = !backedUp
    ? messages.profile_data_backup_demo()
    : backup === 'on'
      ? messages.profile_data_backup_on()
      : backup === 'unreachable'
        ? messages.profile_data_backup_unreachable()
        : messages.profile_data_backup_checking()
  return (
    <ProfileSection id="data-title" title={messages.profile_data_title()} className={className} action={<Illustration name="padlock" className="-my-2 w-12 shrink-0" />}>
      <p className="mt-1 text-md leading-relaxed text-foreground-secondary">
        {backedUp ? messages.profile_data_intro_backed_up() : messages.profile_data_intro_demo()}
      </p>
      <ul className="mt-3 flex flex-col gap-1 text-sm text-foreground-muted">
        <li className="flex items-center gap-2">
          <Icon name="refresh" className="size-3.5 shrink-0" />
          {meta ? messages.profile_data_synced({ when: formatRelativeTime(meta.syncedAt) }) : state ? messages.profile_data_not_synced() : messages.profile_data_sync_checking()}
        </li>
        <li className="flex items-center gap-2">
          <Icon name="lock" className="size-3.5 shrink-0 text-success" />
          {backupText}
        </li>
      </ul>

      <details className="group mt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-foreground-secondary hover:text-ink [&::-webkit-details-marker]:hidden">
          <Icon name="chevron-right" className="size-4 transition-transform group-open:rotate-90" />
          {messages.profile_data_protection_summary()}
        </summary>
        <ul className="flex flex-col gap-1.5 pb-1 pl-5.5 text-sm text-foreground-secondary">
          {Object.entries(PROTECTION).map(([key, point]) => (
            <li key={key} className="flex gap-2">
              <Icon name="shield" className="mt-0.5 size-4 shrink-0 text-success-text" />
              {point()}
            </li>
          ))}
        </ul>
        {state && (
          <p className="mt-2 pl-5.5 text-xs text-foreground-muted">
            {meta ? `${messages.profile_data_history({ count: meta.transactions, shown: formatCount(meta.transactions), date: formatDayYear(meta.historyFrom) })} · ` : ''}
            {messages.profile_data_size({ size: formatCount(Math.ceil(state.bytes / 1024)) })}
          </p>
        )}
      </details>

      <AnalyticsRow />
      {error && <p className="mt-2 text-sm text-danger-text">{error}</p>}

      <div className="mt-4 flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={sync} disabled={activity !== null} className="btn btn-secondary px-3 text-sm">
            <Icon name="refresh" className={`size-4 ${activity === 'syncing' ? 'animate-spin' : ''}`} />
            {activity === 'syncing' ? messages.profile_data_syncing() : messages.profile_data_sync()}
          </button>
          <button type="button" onClick={() => void download()} disabled={busy !== null} className="btn btn-secondary px-3 text-sm">
            <Icon name="download" className="size-4" />
            {busy === 'export' ? messages.profile_data_export_pending() : messages.profile_data_export()}
          </button>
          {!confirming && (
            <button type="button" onClick={() => setConfirming(true)} disabled={busy !== null} className="btn btn-ghost px-3 text-sm">
              <Icon name="trash" className="size-4" />
              {messages.profile_data_remove()}
            </button>
          )}
        </div>
        {confirming && (
          <div className="rounded-control border border-danger/30 bg-danger-soft p-3 text-sm text-danger-text">
            <p className="font-medium">{messages.profile_data_remove_confirm_title()}</p>
            <p className="mt-1">
              {backedUp ? messages.profile_data_remove_confirm_backed_up() : messages.profile_data_remove_confirm_demo()}
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => void clear()} disabled={busy !== null} className="btn btn-danger px-3 text-sm">
                {busy === 'clear' ? messages.profile_data_remove_pending() : messages.profile_data_remove_submit()}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost px-3 text-sm">
                {messages.common_cancel()}
              </button>
            </div>
          </div>
        )}
      </div>
    </ProfileSection>
  )
}
