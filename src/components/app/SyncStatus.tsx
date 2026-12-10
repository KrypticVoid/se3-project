import { Icon } from '~/components/ui/Icon'
import { useSpending } from '~/hooks/useSpending'
import { formatRelativeTime } from '~/lib/dates'
import * as messages from '~/paraglide/messages.js'
import type { Activity } from './spending-context'

const ACTIVITY_TEXT: Record<Exclude<Activity, null>, () => string> = {
  syncing: messages.shell_sync_syncing,
  building: messages.shell_sync_building,
}

const BACKUP_TEXT = {
  on: messages.shell_sync_backed_up,
  off: messages.shell_sync_on_device,
  unreachable: messages.shell_sync_backup_unreachable,
} as const

/** "Encrypted on this device · synced 2 min ago"; `quietOnPhone` hides it on phones unless busy. */
export function SyncStatus({ quietOnPhone = false }: { quietOnPhone?: boolean }) {
  const { meta, activity, backup, sync, syncError } = useSpending()
  const where = BACKUP_TEXT[backup ?? 'off']()
  const quiet = quietOnPhone && activity === null
  return (
    <div className={`mt-1.5 flex items-center gap-1.5 text-sm text-foreground-muted ${quiet ? 'max-lg:sr-only' : ''}`}>
      <Icon name="lock" className="size-3.5 shrink-0 text-success" />
      <p aria-live="polite" className="truncate">
        {activity ? (
          ACTIVITY_TEXT[activity]()
        ) : meta ? (
          <>
            {where}
            {!syncError && <span className="hidden sm:inline"> · {messages.shell_sync_synced_ago({ when: formatRelativeTime(meta.syncedAt) })}</span>}
          </>
        ) : (
          where
        )}
      </p>
      {/* inline-action gives it a 44px hit area on touch screens. */}
      <button
        type="button"
        onClick={sync}
        disabled={activity !== null}
        className={`inline-action btn btn-ghost size-7 min-h-7 p-0 ${quiet ? 'max-lg:hidden' : ''}`}
        aria-label={messages.shell_sync_now()}
        title={messages.shell_sync_now()}
      >
        <Icon name="refresh" className={`size-3.5 ${activity === 'syncing' ? 'animate-spin' : ''}`} />
      </button>
    </div>
  )
}
