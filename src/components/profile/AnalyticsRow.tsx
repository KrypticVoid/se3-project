import { useAnalyticsState } from '~/hooks/useAnalyticsState'
import { chooseAnalytics } from '~/lib/analytics'
import { SwitchRow } from './SwitchRow'

/** Hidden when analytics is off for this site. */
export function AnalyticsRow() {
  const { available, consent } = useAnalyticsState()
  if (!available) return null
  return (
    <SwitchRow
      className="mt-1"
      title="Usage analytics"
      detail="Count which features you use, with PostHog. Never your transactions, amounts, balances or searches."
      checked={consent === 'allowed'}
      onChange={(on) => chooseAnalytics(on ? 'allowed' : 'declined')}
    />
  )
}
