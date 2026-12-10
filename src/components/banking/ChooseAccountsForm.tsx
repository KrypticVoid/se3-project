import { useState } from 'react'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { FormAlert } from '~/components/ui/FormAlert'
import { linkAccounts } from '~/lib/banking/client'
import type { Connection } from '~/lib/banking/schema'
import { errorText } from '~/lib/error-text'
import type { Goal } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { AccountChoices } from './AccountChoices'
import { goalsFollowing } from './bank-removal'
import { ConfirmRemoveBankFooter } from './ConfirmRemoveBankFooter'
import { GoalWarnings } from './GoalWarnings'

export function ChooseAccountsForm({
  connection,
  initiallyOff,
  goals,
  onClose,
  onSaved,
  onRemoveBank,
}: {
  connection: Connection
  initiallyOff?: string
  goals: Goal[]
  onClose: () => void
  onSaved: (connection: Connection, turnedOff: string[]) => void
  onRemoveBank: () => Promise<void>
}) {
  const bank = connection.institutionName
  const linked = connection.linkedAccountIds
  const [selected, setSelected] = useState(() => new Set(linked.filter((id) => id !== initiallyOff)))
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const turningOff = linked.filter((id) => !selected.has(id))
  const changed = turningOff.length > 0 || [...selected].some((id) => !linked.includes(id))
  // Every account would go: that's removing the bank, so the warnings cover all of them.
  const leaving = selected.size === 0 ? connection.available.map((account) => account.id) : turningOff
  const followed = goalsFollowing(goals, leaving)
  const names = connection.available.filter((account) => turningOff.includes(account.id)).map((account) => account.name)

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (failure) {
      setError(errorText(failure))
      setBusy(false)
    }
  }

  const save = () =>
    run(async () => {
      // In the bank's own order, so the list reads the same next time.
      const chosen = connection.available.map((account) => account.id).filter((id) => selected.has(id))
      const updated = await linkAccounts(connection.id, chosen)
      onSaved(updated, turningOff)
      onClose()
    })

  return (
    <>
      <DialogBody>
        <FormAlert message={error} />
        <AccountChoices accounts={connection.available} selected={selected} onChange={setSelected}>
          {messages.banking_choose_accounts_legend({ bank })}
        </AccountChoices>
        <div aria-live="polite" className="mt-4">
          {selected.size === 0 ? (
            <p className="text-sm text-foreground-secondary">
              {messages.banking_choose_accounts_remove_instead({ count: connection.available.length, bank })}{' '}
              {!removing && (
                <button type="button" onClick={() => setRemoving(true)} className="font-medium text-accent-text underline-offset-2 hover:underline">
                  {messages.banking_remove_bank_button({ bank })}
                </button>
              )}
            </p>
          ) : (
            names.length > 0 && (
              <p className="text-sm text-foreground-secondary">
                {messages.banking_choose_accounts_leaving({ accounts: names.reduce((list, name) => messages.banking_choose_accounts_names_list({ list, name })) })}
              </p>
            )
          )}
          <GoalWarnings goals={followed} accounts={connection.available} />
        </div>
      </DialogBody>
      <DialogFooter>
        {removing && selected.size === 0 ? (
          <ConfirmRemoveBankFooter bank={bank} busy={busy} onKeep={() => setRemoving(false)} onRemove={() => void run(onRemoveBank)} />
        ) : (
          <>
            <button type="button" onClick={onClose} className="btn btn-ghost px-4">
              {messages.common_cancel()}
            </button>
            <button type="button" disabled={busy || selected.size === 0 || !changed} onClick={() => void save()} className="btn btn-primary px-5">
              {busy ? messages.common_saving() : messages.common_save()}
            </button>
          </>
        )}
      </DialogFooter>
    </>
  )
}
