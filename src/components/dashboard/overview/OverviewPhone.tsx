import { useRef, useState } from 'react'
import { tabPanel } from '~/components/ui/tab-panel'
import { TabList } from '~/components/ui/TabList'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import type { Dashboard } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { Glance } from './Glance'
import { Insights } from './Insights'
import { Pace } from './Pace'
import { WhereItWent } from './WhereItWent'

type Story = 'summary' | 'notes' | 'where'

/** The notes have the screen to themselves: three fit on most phones before "Show all". */
const ROOM_FOR_THREE_NOTES = '(min-height: 740px)'

const STORIES: { id: Story; label: () => string }[] = [
  { id: 'summary', label: messages.overview_story_summary },
  { id: 'notes', label: messages.overview_story_notes },
  { id: 'where', label: messages.overview_story_where },
]

/** One story at a time under fixed tabs; all stay mounted so ORORA's read carries on whichever shows. */
export function OverviewPhone({ dashboard, period }: { dashboard: Dashboard; period: Period | undefined }) {
  const [story, setStory] = useState<Story>('summary')
  const scroller = useRef<HTMLDivElement>(null)
  const props = { dashboard, period }
  const notesShown = useMediaQuery(ROOM_FOR_THREE_NOTES) ? 3 : 2
  const show = (next: Story) => {
    setStory(next)
    // Each story starts at its top, not wherever the last one was left.
    scroller.current?.scrollTo({ top: 0 })
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h2 className="sr-only">{messages.overview_heading({ range: dashboard.window.label })}</h2>
      {/* Tabs sized to their words, so "Worth knowing" never gets cut off. */}
      <TabList
        idPrefix="story"
        label={messages.overview_stories_label()}
        value={story}
        onChange={show}
        tabs={STORIES.map((item) => ({ id: item.id, label: item.label() }))}
        className="mx-5 shrink-0 *:flex-auto *:px-2.5 sm:mx-7"
      />
      <div ref={scroller} className="scroll-area min-h-0 flex-1 px-5 pt-6 pb-6 phone-short:pt-4 phone-short:pb-2.5 sm:px-7">
        <div {...tabPanel('story', 'summary')} hidden={story !== 'summary'} className="flex flex-col gap-6">
          <Glance {...props} compact className="flex" />
          <Pace {...props} className="flex" />
        </div>
        <div {...tabPanel('story', 'notes')} hidden={story !== 'notes'}>
          <Insights {...props} compact limit={notesShown} className="flex" />
        </div>
        <div {...tabPanel('story', 'where')} hidden={story !== 'where'}>
          <WhereItWent {...props} compact className="flex" />
        </div>
      </div>
    </div>
  )
}
