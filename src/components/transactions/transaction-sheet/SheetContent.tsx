import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { useId, useRef, useState } from 'react'
import { Amount } from '~/components/ui/Amount'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { useSafeAction } from '~/hooks/useSafeAction'
import { useToast } from '~/hooks/useToast'
import { useDashboard } from '~/hooks/useDashboard'
import { useSpending } from '~/hooks/useSpending'
import { track } from '~/lib/analytics'
import { formatCount, formatSignedMoney } from '~/lib/money'
import { accountLabel } from '~/lib/spending/accounts'
import { CATEGORY_LABELS, isSpendingCategory } from '~/lib/spending/categories'
import type { DashboardTransaction } from '~/lib/spending/insights'
import { describeSource, type RemovedOwn } from '~/lib/spending/removal'
import * as messages from '~/paraglide/messages.js'
import { CategoryPicker } from '../CategoryPicker'
import { showDescription } from '../show-description'
import { GoalLine } from './GoalLine'
import { RemoveConfirmation } from './RemoveConfirmation'

type Confirming = null | 'one' | 'statement'

export function SheetContent({ transaction, onClose, onRemoved }: { transaction: DashboardTransaction; onClose: () => void; onRemoved: () => void }) {
  const dashboard = useDashboard()
  const actions = useSpending()
  const { notify } = useToast()
  const safely = useSafeAction()
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [busy, setBusy] = useState(false)
  const removeRef = useRef<HTMLButtonElement>(null)
  const categoryId = useId()

  const source = describeSource(transaction, dashboard.accounts, dashboard.statements)
  const goal = transaction.goalId ? dashboard.goals.find((row) => row.goal.id === transaction.goalId)?.goal : undefined
  const budget = transaction.budgetId ? dashboard.budgets.rows.find((row) => row.id === transaction.budgetId) : undefined
  const sourceLine = source.kind === 'manual' ? `${source.label} · ${accountLabel(transaction.accountId, dashboard.accounts)}` : source.label

  // Close first: the page behind a modal dialog is inert, so focus can only move once it has gone.
  const finish = () => {
    onClose()
    requestAnimationFrame(() => requestAnimationFrame(onRemoved))
  }

  async function removeOwn() {
    setBusy(true)
    let removed: RemovedOwn | null = null
    const ok = await safely(async () => {
      removed = await actions.removeOwnTransactions([transaction.id])
    }, messages.transactions_remove_error({ merchant: transaction.merchant }))
    setBusy(false)
    if (!ok || !removed) return
    const undo: RemovedOwn = removed
    track('transaction_deleted', { source: source.kind })
    finish()
    notify({
      message: messages.transactions_toast_removed({ merchant: transaction.merchant, amount: formatSignedMoney(transaction.amount) }),
      action: { label: messages.common_undo(), onClick: () => void safely(() => actions.restoreOwnTransactions(undo)) },
    })
  }

  async function hideFromBank(bank: string | null) {
    setBusy(true)
    const ok = await safely(
      () => actions.hideTransactions([{ id: transaction.id, accountId: transaction.accountId, date: transaction.date }]),
      messages.transactions_remove_error({ merchant: transaction.merchant }),
    )
    setBusy(false)
    if (!ok) return
    track('transaction_deleted', { source: 'bank' })
    finish()
    notify({
      message:
        bank === null
          ? messages.transactions_toast_hidden_unknown_bank({ merchant: transaction.merchant })
          : messages.transactions_toast_hidden({ merchant: transaction.merchant, bank }),
      action: { label: messages.common_undo(), onClick: () => void safely(() => actions.unhideTransactions([transaction.id])) },
    })
  }

  async function removeStatement(statementId: string, fileName: string) {
    setBusy(true)
    let removed: Awaited<ReturnType<typeof actions.removeStatement>> = null
    const ok = await safely(async () => {
      removed = await actions.removeStatement(statementId)
    }, messages.transactions_statement_remove_error({ fileName }))
    setBusy(false)
    if (!ok) return
    finish()
    const undo = removed as Awaited<ReturnType<typeof actions.removeStatement>>
    notify({
      message: undo
        ? messages.transactions_toast_statement_removed({ count: undo.rows.length, shown: formatCount(undo.rows.length), fileName })
        : messages.transactions_toast_statement_removed_no_rows({ fileName }),
      action: undo ? { label: messages.common_undo(), onClick: () => void safely(() => actions.importStatement(undo.statement, undo.rows)) } : undefined,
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
        <Amount as="p" size="display" cents={transaction.amount} />
        <p className="mt-2 text-sm text-foreground-secondary">{sourceLine}</p>
        {showDescription(transaction) && <p className="mt-0.5 text-sm text-foreground-muted">{transaction.description}</p>}

        <div className="mt-7 flex flex-col gap-5">
          {transaction.amount < 0 && isSpendingCategory(transaction.category) ? (
            <div>
              <label htmlFor={categoryId} className="text-sm text-foreground-secondary">
                {messages.transactions_sheet_category_label()}
              </label>
              <div className="mt-1.5">
                <CategoryPicker transaction={transaction} variant="field" id={categoryId} />
              </div>
            </div>
          ) : (
            // Money in, and moves between savings and debt, aren't purchases: their category isn't a choice.
            <p className="text-sm text-foreground-secondary">
              {messages.transactions_sheet_category_label()} <span className="ml-1 text-ink">{CATEGORY_LABELS[transaction.category]}</span>
            </p>
          )}
          <GoalLine transaction={transaction} goal={goal} />
          {budget && (
            <p className="text-sm text-foreground-secondary">
              <ParaglideMessage
                message={messages.transactions_sheet_budget}
                inputs={{ name: budget.name }}
                markup={{ budget: ({ children }) => <span className="text-ink">{children}</span> }}
              />
            </p>
          )}
        </div>
      </DialogBody>

      <DialogFooter>
        {confirming ? (
          <RemoveConfirmation
            transaction={transaction}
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
              {messages.common_remove()}
            </button>
            <button type="button" onClick={onClose} className="btn btn-primary px-6">
              {messages.common_done()}
            </button>
          </>
        )}
      </DialogFooter>
    </>
  )
}
