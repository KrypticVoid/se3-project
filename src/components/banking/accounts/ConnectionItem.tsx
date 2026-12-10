import { useRef, useState } from 'react'
import { goalsFollowing } from '~/components/banking/bank-removal'
import { BankBadge } from '~/components/banking/BankBadge'
import { Icon } from '~/components/ui/Icon'
import { isOrora, type Connection } from '~/lib/banking/schema'
import { formatDayYear, formatRelativeTime } from '~/lib/dates'
import { errorText } from '~/lib/error-text'
import type { Goal, HiddenTransaction } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { AccountList } from './AccountList'
import { ConfirmRemoveBank } from './ConfirmRemoveBank'
import { StatusNote } from './StatusNote'

const DAY_MS = 86_400_000

/** "Standard Bank" → SB, "Capitec" → CA. */
const initialsOf = (name: string) => {
  const words = name.trim().split(/\s+/)
  return (words.length > 1 ? words.map((word) => word[0]).join('') : name).slice(0, 2).toUpperCase()
}

export function ConnectionItem({
  connection,
  goals,
  hidden,
  onResume,
  onRenew,
  onChoose,
  onRemove,
  onBringBack,
}: {
  connection: Connection
  goals: Goal[]
  hidden: HiddenTransaction[]
  onResume: () => void
  onRenew: () => Promise<void>
  onChoose: () => void
  onRemove: () => Promise<void>
  onBringBack: (ids: string[]) => Promise<void>
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const removeRef = useRef<HTMLButtonElement>(null)
  const daysLeft = Math.ceil((Date.parse(connection.consentExpiresAt) - Date.now()) / DAY_MS)
  const linked = connection.available.filter((account) => connection.linkedAccountIds.includes(account.id))
  const own = isOrora(connection)
  const unfinished = connection.status === 'pending' || linked.length === 0
  const until = formatDayYear(connection.consentExpiresAt.slice(0, 10))

  async function act(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  const status = unfinished
    ? { tone: 'neutral' as const, label: messages.banking_connection_status_unfinished() }
    : connection.status === 'expired'
      ? { tone: 'bad' as const, label: messages.banking_connection_status_expired() }
      : !own && daysLeft <= 14
        ? { tone: 'warn' as const, label: messages.banking_connection_status_renew({ days: daysLeft }) }
        : null

  return (
    <li className="py-4">
      <div className="flex items-center gap-3">
        <BankBadge initials={own ? 'OR' : initialsOf(connection.institutionName)} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{connection.institutionName}</p>
          <p className="truncate text-xs text-foreground-muted">
            {own
              ? messages.banking_connection_orora_detail()
              : connection.lastSyncedAt
                ? messages.banking_connection_synced_detail({ when: formatRelativeTime(connection.lastSyncedAt), until })
                : messages.banking_connection_unsynced_detail({ until })}
          </p>
        </div>
        {status && <StatusNote tone={status.tone} label={status.label} />}
      </div>
      <AccountList accounts={linked} hidden={hidden} onBringBack={onBringBack} />
      {error && <p className="mt-2 ml-[3.25rem] text-xs text-danger-text">{error}</p>}
      <div className="mt-3 ml-[3.25rem] flex flex-wrap items-center gap-x-5 gap-y-2">
        {confirming ? (
          <ConfirmRemoveBank
            bank={connection.institutionName}
            goals={goalsFollowing(goals, linked.map((account) => account.id))}
            accounts={linked}
            busy={busy}
            onRemove={() => void act(onRemove)}
            onKeep={() => {
              setConfirming(false)
              requestAnimationFrame(() => removeRef.current?.focus())
            }}
          />
        ) : (
          <>
            {unfinished && (
              <button type="button" onClick={onResume} className="btn btn-secondary min-h-8 px-3 text-xs">
                {messages.banking_connection_finish()}
              </button>
            )}
            {!own && !unfinished && status && status.tone !== 'neutral' && (
              <button type="button" disabled={busy} onClick={() => void act(onRenew)} className="btn btn-secondary min-h-8 px-3 text-xs">
                <Icon name="refresh" className="size-3.5" />
                {busy ? messages.banking_connection_renewing() : messages.banking_connection_renew()}
              </button>
            )}
            {!unfinished && connection.available.length > 1 && (
              <button type="button" onClick={onChoose} className="inline-action min-h-8 text-xs font-medium text-foreground-secondary hover:text-ink">
                {messages.banking_connection_choose_accounts()}
              </button>
            )}
            <button ref={removeRef} type="button" onClick={() => setConfirming(true)} className="inline-action min-h-8 text-xs font-medium text-danger-text hover:underline">
              {messages.common_remove()}
            </button>
          </>
        )}
      </div>
    </li>
  )
}
