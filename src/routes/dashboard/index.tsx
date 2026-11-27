import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { Lead, Notes, Pace, PlanLine, WhereItWent } from '~/components/dashboard/Overview'
import { TabList } from '~/components/ui/Tabs'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { useDashboard } from '~/hooks/useSpending'

export const Route = createFileRoute('/dashboard/')({
  head: () => ({ meta: [{ title: 'Overview · ORORA' }] }),
  component: OverviewPage,
})

const SECTIONS = [
  { id: 'summary', label: 'Summary' },
  { id: 'details', label: 'Details' },
] as const
type Section = (typeof SECTIONS)[number]['id']

/**
 * Two rows that line up across two columns: the period's number beside the
 * note that matters, then how the spending added up beside where it went (and
 * the plan under it). The page sits as tall as its content; phones show one
 * column at a time.
 */
function OverviewPage() {
  const dashboard = useDashboard()
  const { period } = Route.useSearch()
  const wide = useMediaQuery('(min-width: 1024px)')
  const [section, setSection] = useState<Section>('summary')
  const props = { dashboard, period }
  const only = (s: Section) => (section === s ? 'flex' : 'hidden lg:flex')

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h2 className="sr-only">Overview for {dashboard.window.label}</h2>
      <TabList
        idPrefix="overview"
        panelId="overview-panel"
        label="Overview section"
        className="mx-5 mb-4 shrink-0 sm:mx-7 lg:hidden"
        value={section}
        onChange={setSection}
        tabs={SECTIONS.map((s) => ({ id: s.id, label: s.label }))}
      />

      <div
        {...(wide ? {} : { role: 'tabpanel', id: 'overview-panel', 'aria-labelledby': `overview-tab-${section}` })}
        className="scroll-area flex min-h-0 flex-1 flex-col gap-9 px-5 pb-6 sm:px-7 lg:grid lg:pb-1 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:content-start lg:gap-x-16 lg:gap-y-11 lg:px-10 lg:short:gap-y-8 xl:gap-x-24"
      >
        <Lead {...props} className={`${only('summary')} lg:col-start-1 lg:row-start-1`} />
        <Pace {...props} className={`${only('summary')} lg:col-start-1 lg:row-start-2`} />
        <Notes {...props} className={`${only('details')} lg:col-start-2 lg:row-start-1`} />
        <div className={`${only('details')} min-w-0 flex-col gap-6 lg:col-start-2 lg:row-start-2 lg:short:gap-4`}>
          <WhereItWent {...props} className="flex" />
          <PlanLine {...props} />
        </div>
      </div>
    </div>
  )
}
