import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { Glance, SpendLead } from '~/components/dashboard/Overview'
import { TabList } from '~/components/ui/Tabs'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { useDashboard } from '~/hooks/useSpending'

export const Route = createFileRoute('/dashboard/')({
  head: () => ({ meta: [{ title: 'Overview · ORORA' }] }),
  component: OverviewPage,
})

const SECTIONS = [
  { id: 'summary', label: 'Summary' },
  { id: 'details', label: 'Where it went' },
] as const
type Section = (typeof SECTIONS)[number]['id']

/**
 * Two columns with room to breathe: the period's one number, its chart and the
 * plan on the left; the note that matters and where the money went on the
 * right. Both are as tall as their content, so the page ends where the data
 * does. Phones show one at a time.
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
        className="mx-5 mb-3 shrink-0 sm:mx-7 lg:hidden"
        value={section}
        onChange={setSection}
        tabs={SECTIONS.map((s) => ({ id: s.id, label: s.label }))}
      />

      <div
        {...(wide ? {} : { role: 'tabpanel', id: 'overview-panel', 'aria-labelledby': `overview-tab-${section}` })}
        className="min-h-0 flex-1 max-lg:overflow-y-auto max-lg:overscroll-contain lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]"
      >
        <SpendLead {...props} className={only('summary')} />
        <Glance {...props} className={only('details')} />
      </div>
    </div>
  )
}
