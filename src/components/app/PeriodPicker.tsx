import { useNavigate } from '@tanstack/react-router'
import { Select } from '~/components/ui/Select'
import { useSpending } from '~/hooks/useSpending'
import { usePreferences } from '~/hooks/usePreferences'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import type { Period } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

/** "Showing [this month ▾]"; `bare` drops the lead word on phones, and `lead` swaps it ("Spent"). */
export function PeriodPicker({ className = '', bare = false, lead = messages.shell_period_lead() }: { className?: string; bare?: boolean; lead?: string }) {
  const { period } = useSpending()
  const { defaultPeriod } = usePreferences()
  const navigate = useNavigate()
  const choose = (next: Period) =>
    void navigate({
      to: '.',
      search: (previous: Record<string, unknown>) => ({ ...previous, period: next === defaultPeriod ? undefined : next, page: undefined }),
      replace: true,
    })

  return (
    <div className={`flex items-baseline gap-2 text-base text-foreground-muted lg:text-lg ${className}`}>
      {/* The control is named "Showing" itself, so screen readers hear it once. */}
      <span aria-hidden="true" className={bare ? 'max-lg:hidden' : undefined}>
        {lead}
      </span>
      <Select
        variant="inline"
        aria-label={messages.shell_period_picker_label()}
        label={messages.shell_period_list_label()}
        value={period}
        onChange={choose}
        options={PERIOD_OPTIONS.map((option) => ({ value: option.id, label: option.label.charAt(0).toLowerCase() + option.label.slice(1) }))}
      />
    </div>
  )
}
