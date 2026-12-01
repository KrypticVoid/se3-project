import type { Dashboard } from '~/lib/spending/insights'
import { useSpending } from './useSpending'

/** The dashboard, for components that only render once it has loaded. */
export function useDashboard(): Dashboard {
  const { dashboard } = useSpending()
  if (!dashboard) throw new Error('useDashboard called before the dashboard loaded')
  return dashboard
}
