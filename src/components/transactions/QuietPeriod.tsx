import { useNavigate } from '@tanstack/react-router'
import { EmptyState } from '~/components/ui/EmptyState'
import { useDashboard } from '~/hooks/useDashboard'
import { useSpending } from '~/hooks/useSpending'
import { usePreferences } from '~/hooks/usePreferences'
import * as messages from '~/paraglide/messages.js'

/** Transactions exist, just none in the period on screen. */
export function QuietPeriod() {
  const dashboard = useDashboard()
  const { period } = useSpending()
  const { defaultPeriod } = usePreferences()
  const navigate = useNavigate()
  return (
    <EmptyState
      illustration="magnifier"
      title={messages.transactions_quiet_period_title({ period: dashboard.window.label })}
      action={
        period !== '12m' && (
          <button
            type="button"
            onClick={() =>
              void navigate({
                to: '.',
                search: (previous: Record<string, unknown>) => ({
                  ...previous,
                  period: defaultPeriod === '12m' ? undefined : ('12m' as const),
                  page: undefined,
                }),
                replace: true,
              })
            }
            className="btn btn-secondary px-4 text-sm"
          >
            {messages.transactions_quiet_period_show_year_button()}
          </button>
        )
      }
    />
  )
}
