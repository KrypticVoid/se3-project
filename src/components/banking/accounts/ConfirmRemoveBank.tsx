import { useEffect, useId, useRef } from 'react'
import { removeBankMessage } from '~/components/banking/bank-removal'
import { GoalWarnings } from '~/components/banking/GoalWarnings'
import type { Account, Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

/** What removing the bank means and any goal it affects, in place; focus starts on Keep. */
export function ConfirmRemoveBank({
  bank,
  goals,
  accounts,
  busy,
  onRemove,
  onKeep,
}: {
  bank: string
  goals: Goal[]
  accounts: Account[]
  busy: boolean
  onRemove: () => void
  onKeep: () => void
}) {
  const messageId = useId()
  const keepRef = useRef<HTMLButtonElement>(null)
  useEffect(() => keepRef.current?.focus(), [])
  return (
    <div role="group" aria-labelledby={messageId} className="w-full rounded-control bg-surface px-4 py-3">
      <p id={messageId} className="text-sm text-ink">
        {removeBankMessage(bank)}
      </p>
      <GoalWarnings goals={goals} accounts={accounts} />
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <button type="button" disabled={busy} onClick={onRemove} className="btn btn-danger min-h-8 px-3 text-xs">
          {busy ? messages.common_removing() : messages.banking_remove_bank_button({ bank })}
        </button>
        <button ref={keepRef} type="button" onClick={onKeep} className="btn btn-ghost min-h-8 px-3 text-xs">
          {messages.common_keep()}
        </button>
      </div>
    </div>
  )
}
