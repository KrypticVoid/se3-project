import { memo } from 'react'
import { Amount } from '~/components/ui/Amount'
import { Icon } from '~/components/ui/Icon'
import { Select } from '~/components/ui/Select'
import { formatDay } from '~/lib/dates'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import { CATEGORY_OPTIONS, isSure, type ReviewRow } from './review-rows'

// Memoised: in a long statement, changing one line re-renders that line, not every dropdown.
export const ReviewLine = memo(function ReviewLine({
  row: r,
  aiSlot,
  onUpdate,
}: {
  row: ReviewRow
  /** AI has sorted this statement: every line keeps a slot for its mark, so the dropdowns line up. */
  aiSlot: boolean
  onUpdate: (key: number, patch: Partial<ReviewRow>) => void
}) {
  return (
    <tr className={r.include ? '' : 'opacity-55'}>
      <td className="py-1.5">
        <input
          type="checkbox"
          checked={r.include}
          onChange={(e) => onUpdate(r.key, { include: e.target.checked })}
          aria-label={`Include ${r.merchant} on ${formatDay(r.date)}`}
          className="size-4 accent-[var(--color-accent)]"
        />
      </td>
      <td className="num py-1.5 text-xs text-foreground-secondary">{formatDay(r.date)}</td>
      <td className="py-1.5 pr-2">
        <p className="truncate font-semibold text-ink">{r.merchant}</p>
        <p className="truncate text-xs text-foreground-muted">
          {r.duplicate ? (
            <span className="font-semibold text-warning-text">Already in ORORA · skipped</span>
          ) : (
            r.description
          )}
        </p>
      </td>
      <td className="py-1.5 pr-2">
        {r.amount > 0 ? (
          <span className="text-xs text-foreground-secondary">{CATEGORY_LABELS.income}</span>
        ) : (
          <div className="flex items-center gap-1">
            <Select
              variant="quiet"
              size="sm"
              aria-label={`Category for ${r.merchant}`}
              label="Categories"
              value={r.category}
              onChange={(next) => onUpdate(r.key, { category: next, picked: 'you', confidence: undefined })}
              options={CATEGORY_OPTIONS}
              className={`min-w-0 flex-1 ${isSure(r) ? '' : 'border-warning text-warning-text'}`}
            />
            {r.picked === 'ai' ? (
              <Icon
                name="sparkle"
                className="size-3.5 shrink-0 text-accent-text"
                title={r.confidence === 'low' ? 'Sorted by AI, unsure: check it' : `Sorted by AI (${r.confidence} confidence)`}
              />
            ) : (
              aiSlot && <span aria-hidden="true" className="size-3.5 shrink-0" />
            )}
          </div>
        )}
      </td>
      <Amount as="td" cents={r.amount} className="py-1.5 text-right font-semibold whitespace-nowrap" />
    </tr>
  )
})
