import { useEffect, useId, useRef, useState } from 'react'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import FormAlert from '~/components/ui/FormAlert'
import { linkAccounts } from '~/lib/banking/client'
import type { Connection } from '~/lib/banking/schema'
import type { Account, Goal } from '~/lib/spending/schema'
import { AccountChoices } from './ConnectBankDialog'

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.')

/** What removing a bank means, said the same way wherever it's offered. */
export const removeBankMessage = (bank: string) =>
  `Remove ${bank}? Its transactions leave ORORA. Anything you added or imported stays. You can connect it again any time.`

/** Debt goals that follow one of these accounts, and so stop updating once it stops syncing. */
export const goalsFollowing = (goals: Goal[], accountIds: readonly string[]) =>
  goals.filter((g) => g.kind === 'debt' && g.accountId !== undefined && accountIds.includes(g.accountId))

/** One quiet line per goal that would stop updating. */
export function GoalWarnings({ goals, accounts }: { goals: Goal[]; accounts: Account[] }) {
  if (!goals.length) return null
  return (
    <>
      {goals.map((g) => {
        const account = accounts.find((a) => a.id === g.accountId)
        return (
          <p key={g.id} className="mt-1.5 text-sm text-foreground-secondary">
            Your goal “{g.name}” follows {account ? account.name : 'this card'} and will stop updating.
          </p>
        )
      })}
    </>
  )
}

/**
 * Change which of a bank's accounts ORORA syncs, after connecting it. The
 * transactions of an account that's unticked leave ORORA on the next sync;
 * anything the customer added or imported stays. Unticking every account
 * isn't a choice here: that's removing the bank, which it offers instead.
 */
export function ChooseAccountsDialog({
  open,
  connection,
  initiallyOff,
  goals,
  onClose,
  onSaved,
  onRemoveBank,
}: {
  open: boolean
  connection: Connection | null
  /** An account to start unticked: the one the customer came here to stop syncing. */
  initiallyOff?: string
  goals: Goal[]
  onClose: () => void
  /** Saved: the connection as it is now, and the accounts that stopped syncing. */
  onSaved: (connection: Connection, turnedOff: string[]) => void
  /** Remove the whole bank instead (confirmed here first). */
  onRemoveBank: () => Promise<void>
}) {
  return (
    <Dialog
      open={open && connection !== null}
      onClose={onClose}
      title={`Choose ${connection?.institutionName ?? 'bank'} accounts`}
      description="ORORA syncs the ones you tick."
    >
      {open && connection && (
        <Chooser
          key={`${connection.id}:${initiallyOff ?? ''}`}
          connection={connection}
          initiallyOff={initiallyOff}
          goals={goals}
          onClose={onClose}
          onSaved={onSaved}
          onRemoveBank={onRemoveBank}
        />
      )}
    </Dialog>
  )
}

function Chooser({
  connection: c,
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
  const bank = c.institutionName
  const linked = c.linkedAccountIds
  const [selected, setSelected] = useState(() => new Set(linked.filter((id) => id !== initiallyOff)))
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const turningOff = linked.filter((id) => !selected.has(id))
  const changed = turningOff.length > 0 || [...selected].some((id) => !linked.includes(id))
  // Every account would go: that's removing the bank, so the warnings are about all of them.
  const leaving = selected.size === 0 ? c.available.map((a) => a.id) : turningOff
  const followed = goalsFollowing(goals, leaving)
  const names = c.available.filter((a) => turningOff.includes(a.id)).map((a) => a.name)

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  const save = () =>
    run(async () => {
      // In the bank's own order, so the list reads the same next time.
      const chosen = c.available.map((a) => a.id).filter((id) => selected.has(id))
      const updated = await linkAccounts(c.id, chosen)
      onSaved(updated, turningOff)
      onClose()
    })

  return (
    <>
      <DialogBody>
        <FormAlert message={error} />
        <AccountChoices accounts={c.available} selected={selected} onChange={setSelected}>
          Tick the {bank} accounts to bring into ORORA.
        </AccountChoices>
        <div aria-live="polite" className="mt-4">
          {selected.size === 0 ? (
            <p className="text-sm text-foreground-secondary">
              To stop syncing {c.available.length === 1 ? 'it' : 'all of them'}, remove {bank} instead.{' '}
              {!removing && (
                <button type="button" onClick={() => setRemoving(true)} className="font-medium text-accent-text underline-offset-2 hover:underline">
                  Remove {bank}
                </button>
              )}
            </p>
          ) : (
            names.length > 0 && (
              <p className="text-sm text-foreground-secondary">
                Transactions from {names.join(' and ')} will leave ORORA. Anything you added or imported stays.
              </p>
            )
          )}
          <GoalWarnings goals={followed} accounts={c.available} />
        </div>
      </DialogBody>
      <DialogFooter>
        {removing && selected.size === 0 ? (
          <ConfirmRemove bank={bank} busy={busy} onKeep={() => setRemoving(false)} onRemove={() => void run(onRemoveBank)} />
        ) : (
          <>
            <button type="button" onClick={onClose} className="btn btn-ghost px-4">
              Cancel
            </button>
            <button type="button" disabled={busy || selected.size === 0 || !changed} onClick={() => void save()} className="btn btn-primary px-5">
              {busy ? 'Saving…' : 'Save'}
            </button>
          </>
        )}
      </DialogFooter>
    </>
  )
}

/** Removing the whole bank, said calmly in place of the footer. Focus starts on Keep. */
function ConfirmRemove({ bank, busy, onKeep, onRemove }: { bank: string; busy: boolean; onKeep: () => void; onRemove: () => void }) {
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
          {busy ? 'Removing…' : `Remove ${bank}`}
        </button>
        <button ref={keepRef} type="button" onClick={onKeep} className="btn btn-ghost px-4">
          Keep
        </button>
      </div>
    </div>
  )
}
