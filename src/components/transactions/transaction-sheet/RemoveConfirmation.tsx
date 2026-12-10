import { Link } from '@tanstack/react-router'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { formatDay } from '~/lib/dates'
import { formatCount, formatSignedMoney } from '~/lib/money'
import type { DashboardTransaction } from '~/lib/spending/insights'
import type { TransactionSource } from '~/lib/spending/removal'
import * as messages from '~/paraglide/messages.js'

/** What removing it means, in place of the footer; focus starts on Keep, the safe choice. */
export function RemoveConfirmation({
  transaction,
  source,
  whole,
  busy,
  onKeep,
  onWhole,
  onConfirm,
}: {
  transaction: DashboardTransaction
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

  let message: string
  let more: ReactNode = null
  let confirmLabel = messages.common_remove()

  if (source.kind === 'bank') {
    const { bank, account } = source
    message = bank === null ? messages.transactions_remove_unknown_bank_message() : messages.transactions_remove_bank_message({ bank })
    more = (
      <p className="mt-1.5 text-sm text-foreground-secondary">
        {bank === null || !account
          ? messages.transactions_remove_unknown_bank_keep_out()
          : messages.transactions_remove_bank_keep_out({ account: account.name, bank })}{' '}
        {bank !== null && account && (
          <Link to="/dashboard/accounts" search={{ account: transaction.accountId }} className="font-medium text-accent-text underline-offset-2 hover:underline">
            {messages.transactions_remove_bank_manage_link({ bank })}
          </Link>
        )}
      </p>
    )
    confirmLabel = messages.transactions_remove_anyway_button()
  } else if (source.kind === 'statement' && whole && source.statement) {
    const { fileName, imported } = source.statement
    message = messages.transactions_remove_statement_message({ count: imported, shown: formatCount(imported), fileName })
    confirmLabel = messages.transactions_remove_statement_button({ count: formatCount(imported) })
  } else {
    message = messages.transactions_remove_one_message({ merchant: transaction.merchant, amount: formatSignedMoney(transaction.amount), date: formatDay(transaction.date) })
    if (source.kind === 'statement' && source.statement) {
      const statement = source.statement
      more = (
        <p className="mt-1.5 text-sm text-foreground-secondary">
          {messages.transactions_remove_statement_origin({ fileName: statement.fileName })}{' '}
          {statement.imported > 1 && (
            <button type="button" onClick={onWhole} className="font-medium text-accent-text underline-offset-2 hover:underline">
              {messages.transactions_remove_whole_statement_button({ count: formatCount(statement.imported) })}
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
          {busy ? messages.common_removing() : confirmLabel}
        </button>
        <button ref={keepRef} type="button" onClick={onKeep} className="btn btn-ghost px-4">
          {messages.common_keep()}
        </button>
      </div>
    </div>
  )
}
