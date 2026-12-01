import { Link } from '@tanstack/react-router'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { formatDay } from '~/lib/dates'
import { formatCount, formatSignedMoney } from '~/lib/money'
import type { DashboardTransaction } from '~/lib/spending/insights'
import type { TransactionSource } from '~/lib/spending/removal'
import { transactionsWord } from '../transactions-word'

/** What removing it means, in place of the footer; focus starts on Keep, the safe choice. */
export function RemoveConfirmation({
  t,
  source,
  whole,
  busy,
  onKeep,
  onWhole,
  onConfirm,
}: {
  t: DashboardTransaction
  source: TransactionSource
  /** The whole statement, rather than this one row. */
  whole: boolean
  busy: boolean
  onKeep: () => void
  onWhole: () => void
  onConfirm: () => void
}) {
  const messageId = useId()
  const keepRef = useRef<HTMLButtonElement>(null)
  useEffect(() => keepRef.current?.focus(), [whole])

  const one = `${t.merchant}, ${formatSignedMoney(t.amount)} on ${formatDay(t.date)}`
  let message: string
  let more: ReactNode = null
  let confirmLabel = 'Remove'

  if (source.kind === 'bank') {
    const account = source.account?.name ?? 'that account'
    message = `This came from ${source.bank}. Removing it hides it here, but ${source.bank} still has it, so it can come back if you reconnect the bank.`
    more = (
      <p className="mt-1.5 text-sm text-foreground-secondary">
        To keep everything from {account} out of ORORA, stop syncing that account or remove {source.bank}.{' '}
        {source.account && (
          <Link to="/dashboard/accounts" search={{ account: t.accountId }} className="font-medium text-accent-text underline-offset-2 hover:underline">
            Manage {source.bank} accounts
          </Link>
        )}
      </p>
    )
    confirmLabel = 'Remove anyway'
  } else if (source.kind === 'statement' && whole && source.statement) {
    message = `Remove ${source.statement.fileName} and its ${transactionsWord(source.statement.imported)}? Your budgets and goals will update.`
    confirmLabel = `Remove all ${formatCount(source.statement.imported)}`
  } else {
    message = `Remove ${one}? Your budgets and goals will update.`
    if (source.kind === 'statement' && source.statement) {
      const statement = source.statement
      more = (
        <p className="mt-1.5 text-sm text-foreground-secondary">
          It came from {statement.fileName}.{' '}
          {statement.imported > 1 && (
            <button type="button" onClick={onWhole} className="font-medium text-accent-text underline-offset-2 hover:underline">
              Remove the whole statement ({formatCount(statement.imported)}) instead
            </button>
          )}
        </p>
      )
    }
  }

  return (
    <div role="group" aria-labelledby={messageId} className="w-full py-1">
      <p id={messageId} className="text-sm text-ink">
        {message}
      </p>
      {more}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button type="button" disabled={busy} onClick={onConfirm} className="btn btn-danger px-4">
          {busy ? 'Removing…' : confirmLabel}
        </button>
        <button ref={keepRef} type="button" onClick={onKeep} className="btn btn-ghost px-4">
          Keep
        </button>
      </div>
    </div>
  )
}
