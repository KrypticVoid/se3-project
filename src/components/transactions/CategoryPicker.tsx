import { startTransition, useOptimistic, useState } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Select } from '~/components/ui/Select'
import { useToast } from '~/hooks/useToast'
import { useSpending } from '~/hooks/useSpending'
import { track } from '~/lib/analytics'
import { formatDay } from '~/lib/dates'
import { CATEGORY_LABELS, isSpendingCategory, SPENDING_CATEGORIES, type Category, type SpendingCategory } from '~/lib/spending/categories'
import type { DashboardTransaction } from '~/lib/spending/insights'
import * as messages from '~/paraglide/messages.js'

/** Moves a purchase to another category at once; never disabled, so focus stays put. */
export function CategoryPicker({
  transaction,
  variant = 'row',
  id,
}: {
  transaction: DashboardTransaction
  variant?: 'row' | 'field'
  /** For a <label htmlFor> naming the field. */
  id?: string
}) {
  const { recategorize } = useSpending()
  const { notify } = useToast()
  // Shows the saved category until the rebuilt dashboard has it, while t still has the one it replaced.
  const [saved, setSaved] = useState<{ category: Category; replaced: Category } | null>(null)
  const settled = saved && saved.replaced === transaction.category ? saved.category : transaction.category
  // The latest pick shows while saves are in flight, so a failed one never undoes a later pick.
  const [value, show] = useOptimistic(settled)

  if (transaction.amount > 0 || !isSpendingCategory(transaction.category)) {
    return <span className="text-sm text-foreground-secondary">{CATEGORY_LABELS[transaction.category]}</span>
  }

  // Only called for a category other than the one showing, so overlapping picks save in order.
  function commit(next: SpendingCategory) {
    const replaced = transaction.category
    startTransition(async () => {
      show(next)
      try {
        await recategorize(transaction.id, next === transaction.bankCategory ? null : next)
        startTransition(() => setSaved({ category: next, replaced }))
        track('transaction_recategorized')
      } catch {
        notify({ tone: 'error', message: messages.transactions_recategorize_error({ merchant: transaction.merchant, category: CATEGORY_LABELS[next] }) })
      }
    })
  }

  const edited = transaction.recategorized && (
    <span className="shrink-0 text-accent-text" title={messages.transactions_category_edited_title({ category: CATEGORY_LABELS[transaction.bankCategory] })}>
      <Icon name="pencil" className="size-3" />
      <span className="sr-only">{messages.transactions_category_edited_label()}</span>
    </span>
  )

  return (
    <span className={`inline-flex max-w-full items-center ${variant === 'field' ? 'w-full gap-2' : 'gap-0.5'}`}>
      <Select
        id={id}
        variant={variant === 'field' ? 'field' : 'quiet'}
        aria-label={id ? undefined : messages.transactions_category_picker_label({ merchant: transaction.merchant, date: formatDay(transaction.date) })}
        label={messages.transactions_category_picker_list_label()}
        value={value}
        onChange={(next) => isSpendingCategory(next) && commit(next)}
        options={SPENDING_CATEGORIES.map((category) => ({ value: category, label: CATEGORY_LABELS[category] }))}
        className={variant === 'field' ? 'min-w-0 flex-1' : ''}
      />
      {edited}
    </span>
  )
}
