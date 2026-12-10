import { useAnalyticsState } from '~/hooks/useAnalyticsState'
import { chooseAnalytics } from '~/lib/analytics'
import * as messages from '~/paraglide/messages.js'
import { SwitchRow } from './SwitchRow'

/** Hidden when analytics is off for this site. */
export function AnalyticsRow() {
  const { available, consent } = useAnalyticsState()
  if (!available) return null
  return (
    <SwitchRow
      className="mt-1"
      title={messages.profile_analytics_title()}
      detail={messages.profile_analytics_detail()}
      checked={consent === 'allowed'}
      onChange={(on) => chooseAnalytics(on ? 'allowed' : 'declined')}
    />
  )
}
