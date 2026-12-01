import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'
import { PeriodPicker } from '~/components/app/PeriodPicker'
import { AddTile, Glance, Goals, Insights, Pace, StartHere, WhereItWent } from '~/components/dashboard/Overview'
import { TabList, tabPanel } from '~/components/ui/Tabs'
import { useCompact } from '~/hooks/useMediaQuery'
import { useDashboard } from '~/hooks/useSpending'
import type { Dashboard } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'

export const Route = createFileRoute('/dashboard/')({
  head: () => ({ meta: [{ title: 'Overview · ORORA' }] }),
  // ?lines=food,cat:dining shows the chart following those lines, ahead of the choice remembered on this device
  // (a link from an insight, say). Picking lines in the chart's heading drops it again.
  validateSearch: z.object({ lines: z.string().max(120).optional().catch(undefined) }),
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
 * bands grow with the window. Phones tell one story at a time instead
 * (OverviewPhone below).
 */
function OverviewPage() {
  const dashboard = useDashboard()
  const { period } = Route.useSearch()
  const compact = useCompact()
  const props = { dashboard, period }

  // Nothing at all yet (a new account that chose to start empty): one story, not a page of zeros.
  if (dashboard.empty) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <StartHere dashboard={dashboard} />
      </div>
    )
  }

  if (compact) return <OverviewPhone {...props} />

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

type Story = 'summary' | 'notes' | 'where'

const STORIES: { id: Story; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'notes', label: 'Worth knowing' },
  { id: 'where', label: 'Where it went' },
]

/**
 * Phones: one story at a time, picked under the greeting. Summary is what was
 * spent, how that compares and the chart (the four other figures behind "More
 * figures"); Worth knowing is the read or the notes; Where it went is the
 * split. All three stay mounted (hidden), so ORORA's read carries on whichever
 * is showing. Goals live one tap away under Plan, not here.
 */
function OverviewPhone({ dashboard, period }: { dashboard: Dashboard; period: Period | undefined }) {
  const [story, setStory] = useState<Story>('summary')
  const props = { dashboard, period }
  return (
    <div className="flex flex-col gap-6 px-5 pb-6 phone-short:pb-2.5 sm:px-7">
      <h2 className="sr-only">Overview for {dashboard.window.label}</h2>
      {/* Tabs sized to their words, so "Worth knowing" never gets cut off. */}
      <TabList idPrefix="story" label="Overview" value={story} onChange={setStory} tabs={STORIES} className="*:flex-auto *:px-2.5" />
      <div {...tabPanel('story', 'summary')} hidden={story !== 'summary'} className="flex flex-col gap-6">
        <Glance {...props} compact className="flex" />
        <Pace {...props} className="flex" />
      </div>
      <div {...tabPanel('story', 'notes')} hidden={story !== 'notes'}>
        <Insights {...props} compact limit={2} className="flex" />
      </div>
      <div {...tabPanel('story', 'where')} hidden={story !== 'where'}>
        <WhereItWent {...props} compact className="flex" />
      </div>
    </div>
  )
}
