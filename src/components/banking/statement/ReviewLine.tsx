import { memo } from 'react'
import { Amount } from '~/components/ui/Amount'
import { Icon } from '~/components/ui/Icon'
import { Select } from '~/components/ui/Select'
import type { Confidence } from '~/lib/ai/sorting'
import { formatDay } from '~/lib/dates'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import * as messages from '~/paraglide/messages.js'
import { CATEGORY_OPTIONS, isSure, type ReviewRow } from './review-rows'

const AI_TITLES: Record<Confidence, () => string> = {
  high: messages.banking_statement_row_ai_high,
  medium: messages.banking_statement_row_ai_medium,
  low: messages.banking_statement_row_ai_low,
}

// Memoised: in a long statement, changing one line re-renders that line, not every dropdown.
export const ReviewLine = memo(function ReviewLine({
  row,
  aiSlot,
  onUpdate,
}: {
  row: ReviewRow
  /** AI has sorted this statement: every line keeps a slot for its mark, so the dropdowns line up. */
  aiSlot: boolean
  onUpdate: (key: number, patch: Partial<ReviewRow>) => void
}) {
  return (
    <tr className={row.include ? '' : 'opacity-55'}>
      <td className="py-1.5">
        <input
          type="checkbox"
          checked={row.include}
          onChange={(event) => onUpdate(row.key, { include: event.target.checked })}
          aria-label={messages.banking_statement_row_include_label({ merchant: row.merchant, date: formatDay(row.date) })}
          className="size-4 accent-[var(--color-accent)]"
        />
      </td>
      <td className="num py-1.5 text-xs text-foreground-secondary">{formatDay(row.date)}</td>
      <td className="py-1.5 pr-2">
        <p className="truncate font-semibold text-ink">{row.merchant}</p>
        <p className="truncate text-xs text-foreground-muted">
          {row.duplicate ? (
            <span className="font-semibold text-warning-text">{messages.banking_statement_row_duplicate()}</span>
          ) : (
            row.description
          )}
        </p>
      </td>
      <td className="py-1.5 pr-2">
        {row.amount > 0 ? (
          <span className="text-xs text-foreground-secondary">{CATEGORY_LABELS.income}</span>
        ) : (
          <div className="flex items-center gap-1">
            <Select
              variant="quiet"
              size="sm"
              aria-label={messages.banking_statement_row_category_label({ merchant: row.merchant })}
              label={messages.banking_statement_row_category_picker_label()}
              value={row.category}
              onChange={(next) => onUpdate(row.key, { category: next, picked: 'you', confidence: undefined })}
              options={CATEGORY_OPTIONS}
              className={`min-w-0 flex-1 ${isSure(row) ? '' : 'border-warning text-warning-text'}`}
            />
            {row.picked === 'ai' ? (
              <Icon
                name="sparkle"
                className="size-3.5 shrink-0 text-accent-text"
                title={AI_TITLES[row.confidence ?? 'low']()}
              />
            ) : (
              aiSlot && <span aria-hidden="true" className="size-3.5 shrink-0" />
            )}
          </div>
        )}
      </td>
      <Amount as="td" cents={row.amount} className="py-1.5 text-right font-semibold whitespace-nowrap" />
    </tr>
  )
})
