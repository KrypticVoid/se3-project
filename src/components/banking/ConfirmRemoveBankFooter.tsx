import { useEffect, useId, useRef } from 'react'
import * as messages from '~/paraglide/messages.js'
import { removeBankMessage } from './bank-removal'

/** Removing the whole bank, in place of the footer; focus starts on Keep. */
export function ConfirmRemoveBankFooter({ bank, busy, onKeep, onRemove }: { bank: string; busy: boolean; onKeep: () => void; onRemove: () => void }) {
  const messageId = useId()
  const keepRef = useRef<HTMLButtonElement>(null)
  useEffect(() => keepRef.current?.focus(), [])
  return (
    <div role="group" aria-labelledby={messageId} className="w-full py-1">
      <p id={messageId} className="text-sm text-ink">
        {removeBankMessage(bank)}
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button type="button" disabled={busy} onClick={onRemove} className="btn btn-danger px-4">
          {busy ? messages.common_removing() : messages.banking_remove_bank_button({ bank })}
        </button>
        <button ref={keepRef} type="button" onClick={onKeep} className="btn btn-ghost px-4">
          {messages.common_keep()}
        </button>
      </div>
    </div>
  )
}
