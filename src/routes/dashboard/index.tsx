import { createFileRoute } from '@tanstack/react-router'
import { PeriodPicker } from '~/components/app/PeriodPicker'
import { AddTile, Glance, Goals, Insights, Pace, WhereItWent } from '~/components/dashboard/Overview'
import { useDashboard } from '~/hooks/useSpending'

export const Route = createFileRoute('/dashboard/')({
  head: () => ({ meta: [{ title: 'Overview · ORORA' }] }),
  component: OverviewPage,
})

/**
 * Three bands on one grid of three columns (5 : 3 : 4), so their edges line up:
 *   1. "At a glance": the period's figures in one frosted card, full width,
 *      with the period picker just above it.
 *   2. How the spending added up (no card) across two thirds, the notes in the
 *      last third at the chart's height.
 *   3. Where it went and the goals under the chart, a tile to add a
 *      transaction under the notes.
 * The bands start close under the greeting; the chart and the gaps between
 * bands grow with the window. Phones stack everything in one column that
 * scrolls inside the page.
 */
function OverviewPage() {
  const dashboard = useDashboard()
  const { period } = Route.useSearch()
  const props = { dashboard, period }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h2 className="sr-only">Overview for {dashboard.window.label}</h2>
      <div className="scroll-area flex min-h-0 flex-1 flex-col gap-8 px-5 pb-6 sm:px-7 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,4fr)] lg:content-start lg:gap-x-10 lg:gap-y-[clamp(2rem,calc(7vh-1.75rem),4.5rem)] lg:px-10 lg:pt-2 lg:pb-2 lg:short:gap-y-4 lg:short:pt-0 lg:short:pb-0 xl:gap-x-12">
        <div className="flex flex-col gap-2 lg:col-span-3 lg:short:gap-1">
          <PeriodPicker className="self-start sm:self-end lg:short:text-base" />
          <Glance {...props} className="flex" />
        </div>
        <Pace {...props} className="flex lg:col-span-2" />
        {/* Takes the chart's height on large screens instead of adding its own. */}
        <Insights {...props} className="flex lg:col-start-3 lg:h-0 lg:min-h-full" />
        <WhereItWent {...props} className="flex lg:col-start-1" />
        <Goals {...props} className="flex" />
        <AddTile className="hidden lg:flex" />
      </div>
    </div>
  )
}
