import { useId, useState } from 'react'
import { transactionsWord } from '~/components/transactions/transactions-word'
import { Icon } from '~/components/ui/Icon'
import { formatRange, formatRelativeTime } from '~/lib/dates'
import type { Statement } from '~/lib/spending/schema'

export function StatementItem({ statement: s, onRemove }: { statement: Statement; onRemove: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const messageId = useId()
  return (
    <li className="py-3.5">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-control bg-surface text-foreground-secondary">
          <Icon name="file" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{s.fileName}</p>
          <p className="truncate text-xs text-foreground-muted">
            {s.account.name} ·· {s.account.mask} · {formatRange({ from: s.from, to: s.to })}
          </p>
          <p className="text-xs text-foreground-secondary">
            {transactionsWord(s.imported)} · {s.format.toUpperCase()} · uploaded {formatRelativeTime(s.uploadedAt)}
          </p>
        </div>
        {!confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="btn btn-ghost size-8 min-h-8 p-0"
            aria-label={`Remove ${s.fileName}`}
          >
            <Icon name="trash" className="size-4" />
          </button>
        )}
      </div>
      {confirming && (
        <div role="group" aria-labelledby={messageId} className="mt-2 rounded-control bg-surface px-4 py-3">
          <p id={messageId} className="text-sm text-ink">
            Remove this statement and its {transactionsWord(s.imported)}? Your budgets and goals will update.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true)
                void onRemove().finally(() => setBusy(false))
              }}
              className="btn btn-danger min-h-8 px-3 text-xs"
            >
              {busy ? 'Removing…' : 'Remove'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost min-h-8 px-3 text-xs" autoFocus>
              Keep
            </button>
          </div>
        </div>
      )}
    </li>
  )
}
