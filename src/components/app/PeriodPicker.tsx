import { useNavigate } from '@tanstack/react-router'
import { Select } from '~/components/ui/Select'
import { useSpending } from '~/hooks/useSpending'
import { usePreferences } from '~/lib/preferences'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { Period } from '~/lib/spending/schema'

/**
 * "Showing this month ▾": the period every figure on the page is for, as a
 * sentence with the choice inline. Picking the default period drops it from
 * the address, and any table goes back to its first page.
 *
 * `bare` drops the word "Showing" on phones, where the picker shares a row
 * with the page title ("Transactions  this month ▾"); `lead` swaps the word
 * for another that reads on into the period ("Spent [this month ▾]"). The
 * control is named "Showing" for screen readers either way.
 */
export function PeriodPicker({ className = '', bare = false, lead = 'Showing' }: { className?: string; bare?: boolean; lead?: string }) {
  const { period } = useSpending()
  const { defaultPeriod } = usePreferences()
  const navigate = useNavigate()
  const choose = (next: Period) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, period: next === defaultPeriod ? undefined : next, page: undefined }),
      replace: true,
    })

  return (
    <div className={`flex items-baseline gap-2 text-base text-foreground-muted lg:text-lg ${className}`}>
      {/* The control is named "Showing" itself, so screen readers hear the sentence once. */}
      <span aria-hidden="true" className={bare ? 'max-lg:hidden' : undefined}>
        {lead}
      </span>
      <Select
        variant="inline"
        aria-label="Showing"
        label="Periods"
        value={period}
        onChange={choose}
        options={PERIOD_OPTIONS.map((o) => ({ value: o.id, label: o.label.charAt(0).toLowerCase() + o.label.slice(1) }))}
      />
    </div>
  )
}
