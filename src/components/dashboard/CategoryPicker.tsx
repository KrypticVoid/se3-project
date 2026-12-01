import { useEffect, useState } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Select } from '~/components/ui/Select'
import { useToast } from '~/components/ui/Toast'
import { useSpending } from '~/hooks/useSpending'
import { track } from '~/lib/analytics'
import { formatDay } from '~/lib/dates'
import { CATEGORY_LABELS, isSpendingCategory, SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { DashboardTransaction } from '~/lib/spending/insights'

/** Every spending category, in picker order. */
const CATEGORY_OPTIONS = SPENDING_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))

/**
 * Lets the customer move a purchase to the category they think it belongs in.
 * Used in the transactions table (quiet, inline in the row) and in the
 * transaction's detail sheet (a full field). The choice shows at once and is
 * saved straight away (moving through the open list changes nothing until one
 * is picked); it's rolled back with a message if saving fails. The control
 * never disables, so focus stays put. Money in and moves between savings and
 * debt aren't purchases, so their category reads as plain text.
 */
export function CategoryPicker({
  transaction: t,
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
  const [value, setValue] = useState(t.category)

  useEffect(() => setValue(t.category), [t.category])

  if (t.amount > 0 || !isSpendingCategory(t.category)) {
    return <span className="text-sm text-foreground-secondary">{CATEGORY_LABELS[t.category]}</span>
  }

  function commit(next: SpendingCategory) {
    if (next === t.category) return
    recategorize(t.id, next === t.bankCategory ? null : next)
      .then(() => track('transaction_recategorized'))
      .catch(() => {
        setValue(t.category)
        notify({ tone: 'error', message: `Couldn’t move ${t.merchant} to ${CATEGORY_LABELS[next]}. Please try again.` })
      })
  }

  const edited = t.recategorized && (
    <span className="shrink-0 text-accent-text" title={`Changed by you (the bank said ${CATEGORY_LABELS[t.bankCategory]})`}>
      <Icon name="pencil" className="size-3" />
      <span className="sr-only">Changed by you</span>
    </span>
  )

  return (
    <span className={`inline-flex max-w-full items-center ${variant === 'field' ? 'w-full gap-2' : 'gap-0.5'}`}>
      <Select
        id={id}
        variant={variant === 'field' ? 'field' : 'quiet'}
        aria-label={id ? undefined : `Category for ${t.merchant} on ${formatDay(t.date)}`}
        label="Categories"
        value={value}
        onChange={(next) => {
          setValue(next)
          commit(next as SpendingCategory)
        }}
        options={CATEGORY_OPTIONS}
        className={variant === 'field' ? 'min-w-0 flex-1' : ''}
      />
      {edited}
    </span>
  )
}
