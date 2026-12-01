import { useState } from 'react'
import { tabPanel } from '~/components/ui/tab-panel'
import { TabList } from '~/components/ui/TabList'
import type { Dashboard } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'
import { Glance } from './Glance'
import { Insights } from './Insights'
import { Pace } from './Pace'
import { WhereItWent } from './WhereItWent'

type Story = 'summary' | 'notes' | 'where'

const STORIES: { id: Story; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'notes', label: 'Worth knowing' },
  { id: 'where', label: 'Where it went' },
]

/** One story at a time. All three stay mounted (hidden), so ORORA's read carries on whichever shows. */
export function OverviewPhone({ dashboard, period }: { dashboard: Dashboard; period: Period | undefined }) {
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
