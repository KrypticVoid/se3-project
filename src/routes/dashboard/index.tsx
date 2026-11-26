import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { NotesColumn, SpendLead, WhereItWent } from '~/components/dashboard/Overview'
import { TabList } from '~/components/ui/Tabs'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { useDashboard } from '~/hooks/useSpending'

export const Route = createFileRoute('/dashboard/')({
  head: () => ({ meta: [{ title: 'Overview · ORORA' }] }),
  component: OverviewPage,
})

const SECTIONS = [
  { id: 'summary', label: 'Summary' },
  { id: 'spending', label: 'Where it went' },
  { id: 'notes', label: 'Notes' },
] as const
type Section = (typeof SECTIONS)[number]['id']

/**
 * Three columns split by hairlines, read left to right: the month so far,
 * where it went, and what's worth knowing. Mid-size screens stack the last two
 * in one scrolling column; phones show one at a time.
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
        className="mx-5 my-3 shrink-0 sm:mx-7 lg:hidden"
        value={section}
        onChange={setSection}
        tabs={SECTIONS.map((s) => ({ id: s.id, label: s.label }))}
      />

      <div
        {...(wide ? {} : { role: 'tabpanel', id: 'overview-panel', 'aria-labelledby': `overview-tab-${section}` })}
        className="min-h-0 flex-1 border-t border-border-light max-lg:overflow-y-auto max-lg:overscroll-contain lg:grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.95fr)]"
      >
        <SpendLead {...props} className={`lg:border-r lg:border-border-light ${only('summary')}`} />
        {/* Mid-size screens: the other two share one column that scrolls as a whole. Wide screens: own columns. */}
        <div className="lg:overflow-y-auto lg:overscroll-contain xl:contents">
          <WhereItWent {...props} className={only('spending')} />
          <NotesColumn {...props} className={`lg:border-t lg:border-border-light xl:border-t-0 xl:border-l ${only('notes')}`} />
        </div>
      </div>
    </div>
  )
}
