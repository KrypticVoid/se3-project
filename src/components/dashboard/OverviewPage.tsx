import { getRouteApi } from '@tanstack/react-router'
import { PeriodPicker } from '~/components/app/PeriodPicker'
import { useCompact } from '~/hooks/useCompact'
import { useDashboard } from '~/hooks/useDashboard'
import * as messages from '~/paraglide/messages.js'
import { AddTile } from './overview/AddTile'
import { Glance } from './overview/Glance'
import { Goals } from './overview/Goals'
import { Insights } from './overview/Insights'
import { OverviewPhone } from './overview/OverviewPhone'
import { Pace } from './overview/Pace'
import { StartHere } from './overview/StartHere'
import { WhereItWent } from './overview/WhereItWent'

const routeApi = getRouteApi('/dashboard/')

/** Large screens: three bands on one 5:3:4 grid, so their edges line up. */
export function OverviewPage() {
  const dashboard = useDashboard()
  const { period } = routeApi.useSearch()
  const compact = useCompact()
  const props = { dashboard, period }

  if (dashboard.empty) {
    return (
      <div className="scroll-area flex min-h-0 flex-1 flex-col">
        <StartHere dashboard={dashboard} />
      </div>
    )
  }

  if (compact) return <OverviewPhone {...props} />

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h2 className="sr-only">{messages.overview_heading({ range: dashboard.window.label })}</h2>
      <div className="scroll-area flex min-h-0 flex-1 flex-col gap-8 px-5 pb-6 sm:px-7 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,4fr)] lg:content-start lg:gap-x-10 lg:gap-y-[clamp(2rem,calc(7vh-1.75rem),4.5rem)] lg:px-10 lg:pt-2 lg:pb-2 lg:short:gap-y-4 lg:short:pt-0 lg:short:pb-0 xl:gap-x-12">
        <div className="flex flex-col gap-2 lg:col-span-3 lg:short:gap-1">
          <PeriodPicker className="self-start sm:self-end lg:short:text-base" />
          <Glance {...props} className="flex" />
        </div>
        <Pace {...props} className="flex lg:col-span-2" />
        {/* Takes the chart's height; on short screens also the add tile's row, so more notes show. */}
        <Insights {...props} className="flex lg:col-start-3 lg:h-0 lg:min-h-full lg:short:row-span-2" />
        <WhereItWent {...props} className="flex lg:col-start-1" />
        <Goals {...props} className="flex" />
        <AddTile className="hidden lg:flex lg:short:hidden" />
      </div>
    </div>
  )
}
