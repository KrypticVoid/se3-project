import { Link } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import { Icon } from '~/components/ui/Icon'
import { useSafeAction, useToast } from '~/components/ui/Toast'
import { useDashboard, useSpending } from '~/hooks/useSpending'
import { track } from '~/lib/analytics'
import { formatDay, formatDayYear } from '~/lib/dates'
import { formatCount, formatMoney, formatMoneyWhole, formatSignedMoney } from '~/lib/money'
import { accountLabel } from '~/lib/spending/accounts'
import { CATEGORY_LABELS, isSpendingCategory } from '~/lib/spending/categories'
import { goalsToCount, linkStatus, summarizeLink } from '~/lib/spending/goal-links'
import { followingGoal, type DashboardTransaction, type GoalRow } from '~/lib/spending/insights'
import type { Goal } from '~/lib/spending/schema'
import { describeSource, type RemovedOwn, type TransactionSource } from '~/lib/spending/removal'
import { CategoryPicker } from './CategoryPicker'

/**
 * A note worth showing beside the merchant: not empty, not the merchant again (statement lines
 * often are), and not "Added by you", which older entries stored and the source line already says.
 */
export const showDescription = (t: Pick<DashboardTransaction, 'description' | 'source' | 'merchant'>) =>
  Boolean(t.description) &&
  t.description.trim().toLowerCase() !== t.merchant.trim().toLowerCase() &&
  !(t.source === 'manual' && /^added by you$/i.test(t.description))

const transactionsWord = (n: number) => `${formatCount(n)} ${n === 1 ? 'transaction' : 'transactions'}`

/**
 * One transaction, told as one story: the amount, where it happened and when,
 * where it came from, and its category (which can be changed here). On phones
 * it's a sheet from the bottom of the screen (Dialog does that).
 *
 * Any transaction can be removed, after a calm confirmation that says what
 * removing means for where it came from:
 * - added by you: it's simply gone (with Undo);
 * - imported: the same, or the whole statement instead;
 * - from a bank: the bank still has it, so ORORA keeps it out by id and says
 *   so honestly, with the way to stop syncing that account altogether.
 */
export function TransactionSheet({
  transaction,
  onClose,
  onRemoved,
}: {
  transaction: DashboardTransaction | null
  onClose: () => void
  /** Called once it's removed and the sheet is closing: put focus somewhere sensible, as the row is gone. */
  onRemoved: () => void
}) {
  return (
    <Dialog
      open={transaction !== null}
      onClose={onClose}
      title={transaction?.merchant ?? 'Transaction'}
      description={transaction ? formatDayYear(transaction.date) : undefined}
    >
      {transaction && <SheetContent key={transaction.id} t={transaction} onClose={onClose} onRemoved={onRemoved} />}
    </Dialog>
  )
}

type Confirming = null | 'one' | 'statement'

function SheetContent({ t, onClose, onRemoved }: { t: DashboardTransaction; onClose: () => void; onRemoved: () => void }) {
  const d = useDashboard()
  const actions = useSpending()
  const { notify } = useToast()
  const safely = useSafeAction()
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [busy, setBusy] = useState(false)
  const removeRef = useRef<HTMLButtonElement>(null)
  const categoryId = useId()

  const source = describeSource(t, d.accounts, d.statements)
  const goal = t.goalId ? d.goals.find((g) => g.goal.id === t.goalId)?.goal : undefined
  const budget = t.budgetId ? d.budgets.rows.find((b) => b.id === t.budgetId) : undefined
  const sourceLine = source.kind === 'manual' ? `${source.label} · ${accountLabel(t.accountId, d.accounts)}` : source.label

  // Close first: while the modal dialog is open the page behind it is inert, so
  // focus can only move to the list once the dialog has really gone.
  const finish = () => {
    onClose()
    requestAnimationFrame(() => requestAnimationFrame(onRemoved))
  }

  async function removeOwn() {
    setBusy(true)
    let removed: RemovedOwn | null = null
    const ok = await safely(async () => {
      removed = await actions.removeOwnTransactions([t.id])
    }, `Couldn’t remove ${t.merchant}. Please try again.`)
    setBusy(false)
    if (!ok || !removed) return
    const undo: RemovedOwn = removed
    track('transaction_deleted', { source: source.kind })
    finish()
    notify({
      message: `Removed ${t.merchant} (${formatSignedMoney(t.amount)})`,
      action: { label: 'Undo', onClick: () => void safely(() => actions.restoreOwnTransactions(undo)) },
    })
  }

  async function hideFromBank(bank: string) {
    setBusy(true)
    const ok = await safely(
      () => actions.hideTransactions([{ id: t.id, accountId: t.accountId, date: t.date }]),
      `Couldn’t remove ${t.merchant}. Please try again.`,
    )
    setBusy(false)
    if (!ok) return
    track('transaction_deleted', { source: 'bank' })
    finish()
    notify({
      message: `Removed ${t.merchant} from ORORA. ${bank === 'your bank' ? 'Your bank' : bank} still has it.`,
      action: { label: 'Undo', onClick: () => void safely(() => actions.unhideTransactions([t.id])) },
    })
  }

  async function removeStatement(statementId: string, fileName: string) {
    setBusy(true)
    let removed: Awaited<ReturnType<typeof actions.removeStatement>> = null
    const ok = await safely(async () => {
      removed = await actions.removeStatement(statementId)
    }, `Couldn’t remove ${fileName}. Please try again.`)
    setBusy(false)
    if (!ok) return
    finish()
    const undo = removed as Awaited<ReturnType<typeof actions.removeStatement>>
    notify({
      message: undo ? `Removed ${fileName} and its ${transactionsWord(undo.rows.length)}` : `Removed ${fileName}`,
      action: undo ? { label: 'Undo', onClick: () => void safely(() => actions.importStatement(undo.statement, undo.rows)) } : undefined,
    })
  }

  const keep = () => {
    setConfirming(null)
    // Back to where they were: the footer's Remove button, now showing again.
    requestAnimationFrame(() => removeRef.current?.focus())
  }

  return (
    <>
      <DialogBody>
        <p className={`num font-display text-4xl leading-tight font-normal tracking-tight ${t.amount > 0 ? 'text-success-text' : 'text-ink'}`}>
          {formatSignedMoney(t.amount)}
        </p>
        <p className="mt-2 text-sm text-foreground-secondary">{sourceLine}</p>
        {showDescription(t) && <p className="mt-0.5 text-sm text-foreground-muted">{t.description}</p>}

        <div className="mt-7 flex flex-col gap-5">
          {t.amount < 0 && isSpendingCategory(t.category) ? (
            <div>
              <label htmlFor={categoryId} className="text-sm text-foreground-secondary">
                Category
              </label>
              <div className="mt-1.5">
                <CategoryPicker transaction={t} variant="field" id={categoryId} />
              </div>
            </div>
          ) : (
            // Money in, and moves between savings and debt, aren't purchases: their category isn't a choice.
            <p className="text-sm text-foreground-secondary">
              Category <span className="ml-1 text-ink">{CATEGORY_LABELS[t.category]}</span>
            </p>
          )}
          <GoalLine t={t} goal={goal} />
          {budget && (
            <p className="text-sm text-foreground-secondary">
              Also counts toward <span className="text-ink">{budget.name}</span>
            </p>
          )}
        </div>
      </DialogBody>

      <DialogFooter>
        {confirming ? (
          <Confirmation
            t={t}
            source={source}
            whole={confirming === 'statement'}
            busy={busy}
            onKeep={keep}
            onWhole={() => setConfirming('statement')}
            onConfirm={() => {
              if (confirming === 'statement' && source.kind === 'statement' && source.statement) {
                void removeStatement(source.statement.id, source.statement.fileName)
              } else if (source.kind === 'bank') {
                void hideFromBank(source.bank)
              } else {
                void removeOwn()
              }
            }}
          />
        ) : (
          <>
            <button ref={removeRef} type="button" onClick={() => setConfirming('one')} className="btn btn-ghost mr-auto -ml-2 px-3">
              Remove
            </button>
            <button type="button" onClick={onClose} className="btn btn-primary px-6">
              Done
            </button>
          </>
        )}
      </DialogFooter>
    </>
  )
}

/** One quiet line under a goal's name: what's left, never a bar. */
const goalLeft = (row: GoalRow) =>
  row.goal.kind === 'debt' ? `${formatMoneyWhole(row.current)} owed` : row.remaining > 0 ? `${formatMoneyWhole(row.remaining)} to go` : 'Reached'

/**
 * The transaction and goals, in a line:
 * - linked to a goal: "Counts towards New laptop · Stop counting";
 * - added for a goal: "Moves your goal Holiday fund";
 * - counted by a debt that follows its card: says so;
 * - the other side of a move that already counts (the card payment seen from
 *   the account that paid it): says so, and can't be counted again;
 * - otherwise, when some goal could take it: a quiet "Count towards a goal",
 *   which lists those goals. Linking counts money that's already here once,
 *   instead of it being added again by hand (src/lib/spending/goal-links.ts).
 */
function GoalLine({ t, goal }: { t: DashboardTransaction; goal: Goal | undefined }) {
  const d = useDashboard()
  const { linkToGoal, unlinkFromGoal } = useSpending()
  const { notify } = useToast()
  const safely = useSafeAction()
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const listId = useId()
  const goals = d.goals.map((g) => g.goal)
  const choices = goalsToCount(t, goals, d.allTransactions)
  const follower = followingGoal(t, goals)
  // The other side of this move (the payment as the card saw it, say) already counts towards a goal.
  const mirror = choices.length ? undefined : goals.map((g) => linkStatus(t, g, goals, d.allTransactions)).find((s) => !s.ok && s.reason === 'mirror')

  async function count(target: Goal) {
    setBusy(true)
    const ok = await safely(() => linkToGoal(t.id, target.id), `Couldn’t count ${t.merchant} towards ${target.name}. Please try again.`)
    setBusy(false)
    if (!ok) return
    setChoosing(false)
    track('goal_linked', { source: t.source ?? 'bank' })
    notify({
      message: summarizeLink(t, target.name),
      action: { label: 'Undo', onClick: () => void safely(() => unlinkFromGoal(t.id)) },
    })
  }

  async function stop(from: Goal) {
    setBusy(true)
    const ok = await safely(() => unlinkFromGoal(t.id), `Couldn’t stop counting ${t.merchant}. Please try again.`)
    setBusy(false)
    if (!ok) return
    notify({
      message: `${t.merchant} no longer counts towards ${from.name}`,
      action: { label: 'Undo', onClick: () => void safely(() => linkToGoal(t.id, from.id)) },
    })
  }

  if (t.goalLinked && goal) {
    return (
      <p className="text-sm text-foreground-secondary">
        Counts towards <span className="text-ink">{goal.name}</span>
        <span aria-hidden="true"> · </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void stop(goal)}
          className="rounded-sm text-accent-text underline-offset-2 hover:underline disabled:opacity-60"
        >
          Stop counting
        </button>
      </p>
    )
  }
  if (goal) {
    return (
      <p className="text-sm text-foreground-secondary">
        Moves your goal <span className="text-ink">{goal.name}</span>
      </p>
    )
  }
  if (follower) {
    return (
      <p className="text-sm text-foreground-secondary">
        Already counted in <span className="text-ink">{follower.name}</span>, which follows this account
      </p>
    )
  }
  if (mirror?.reason === 'mirror') {
    return (
      <p className="text-sm text-foreground-secondary">
        Already counted towards <span className="text-ink">{mirror.goal?.name ?? 'a goal'}</span>, as {mirror.twin.merchant} on{' '}
        {formatDay(mirror.twin.date)} from {accountLabel(mirror.twin.accountId, d.accounts)}
      </p>
    )
  }
  if (choices.length === 0) return null
  return (
    <div>
      <button
        type="button"
        aria-expanded={choosing}
        aria-controls={listId}
        onClick={() => setChoosing((open) => !open)}
        className="-my-2 inline-flex min-h-10 items-center gap-1.5 rounded-control text-sm text-accent-text hover:underline"
      >
        <Icon name="flag" className="size-4" />
        Count towards a goal
      </button>
      {choosing && (
        <div id={listId}>
          <p className="mt-2 text-sm text-foreground-secondary">
            {t.amount < 0 ? 'Money moved into savings or paid off a debt' : 'Money put towards a goal'} counts once, as {formatMoney(Math.abs(t.amount))} towards it
            {t.amount < 0 ? ', and no longer as spending.' : '.'}
          </p>
          <div role="group" aria-label="Count it towards" className="mt-2.5 flex flex-col gap-1.5">
            {choices.map((g) => {
              const row = d.goals.find((r) => r.goal.id === g.id)
              return (
                <button
                  key={g.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void count(g)}
                  className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-control border border-border-light bg-card px-3 py-2 text-left transition-colors hover:border-border-control hover:bg-surface disabled:opacity-60"
                >
                  <span
                    aria-hidden="true"
                    className={`inline-flex size-9 shrink-0 items-center justify-center rounded-control text-ink ${g.kind === 'save' ? 'bg-tint-mint' : 'bg-tint-peach'}`}
                  >
                    <Icon name={g.kind === 'save' ? 'savings' : 'debt'} className="size-[50%]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] text-ink">{g.name}</span>
                    {row && <span className="block truncate text-sm text-foreground-muted">{goalLeft(row)}</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Said in place of the footer, calmly (no red band): what removing this means,
 * then [Remove] [Keep]. Focus starts on Keep, the safe choice.
 */
function Confirmation({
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
