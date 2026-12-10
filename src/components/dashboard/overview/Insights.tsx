import { useEffect, useRef, useState } from 'react'
import { useAiRead } from '~/hooks/useAiRead'
import * as messages from '~/paraglide/messages.js'
import { InsightItem, type Note } from './InsightItem'
import { PaneHeading } from './PaneHeading'
import type { PaneProps } from './pane-props'
import { ReadOffer } from './ReadOffer'
import { ReadStatus } from './ReadStatus'
import { visibleNotes } from './visible-notes'

/** ORORA's read once it's on and has arrived; the app's own notes until then. */
export function Insights({
  dashboard,
  period,
  className = '',
  compact = false,
  limit,
}: PaneProps & { compact?: boolean; limit?: number }) {
  const { view, retry, answer } = useAiRead(dashboard)
  const [offerOpen, setOfferOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const firstMoreRef = useRef<HTMLLIElement>(null)
  const read = view.mode === 'ready' ? view.read : null
  // An empty period has nothing to note ("Spending is down 100%" just says it's empty).
  const quiet = dashboard.transactions.length === 0
  const notes: Note[] = read ? read.notes : quiet ? [] : dashboard.insights
  const shown = visibleNotes(notes, limit, expanded)

  // A new read starts at its headline, wherever the reader had scrolled the notes to.
  useEffect(() => {
    if (read) listRef.current?.scrollTo({ top: 0 })
  }, [read])

  return (
    <section
      aria-labelledby="insights-title"
      className={`glass min-w-0 flex-col px-5 pb-1 ${compact && view.mode === 'hidden' ? 'pt-3' : 'pt-2.5'} ${className}`}
    >
      {/* Phones: the story's tab says "Worth knowing", and "Show all N notes" says how many. */}
      <PaneHeading
        id="insights-title"
        hideTitle={compact}
        action={
          compact && view.mode === 'hidden' ? null : (
            <ReadStatus
              view={view}
              onRetry={retry}
              count={notes.length}
              offerOpen={offerOpen}
              onOffer={() => {
                setOfferOpen((open) => !open)
                listRef.current?.scrollTo({ top: 0 })
              }}
            />
          )
        }
      >
        {messages.overview_insights_title()}
      </PaneHeading>
      <div
        ref={listRef}
        className={
          compact
            ? 'mt-1 pb-3'
            : 'scroll-area -mr-3 mt-1 min-h-0 flex-1 pr-3 pb-4'
        }
      >
        {view.mode === 'offer' && offerOpen && <ReadOffer onAnswer={answer} />}
        {/* Keyed by the read, so each new one settles in rather than swapping words under the reader. */}
        <div key={read ? read.headline : 'notes'} className={read ? 'animate-settle' : undefined}>
          {read && <p className="pt-1.5 pb-3 font-display text-[1.0625rem] leading-snug text-ink lg:short:pb-2 lg:short:text-md">{read.headline}</p>}
          {notes.length === 0 ? (
            <p className="pt-1 pb-3 text-md text-foreground-secondary">
              {quiet ? messages.overview_insights_empty_quiet() : messages.overview_insights_empty_steady()}
            </p>
          ) : (
            <>
              <ul className={`divide-y divide-border-light ${read ? 'border-t border-border-light' : ''}`}>
                {shown.map((insight, index) => (
                  <li
                    key={insight.id}
                    // The first note "Show all" opened takes focus, so the reader carries on from there.
                    ref={index === limit ? firstMoreRef : undefined}
                    tabIndex={index === limit ? -1 : undefined}
                    className={`py-3 outline-offset-2 ${read ? '' : 'first:pt-1.5'}`}
                  >
                    <InsightItem insight={insight} period={period} fromRead={Boolean(read)} />
                  </li>
                ))}
              </ul>
              {shown.length < notes.length && (
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(true)
                    requestAnimationFrame(() => firstMoreRef.current?.focus())
                  }}
                  className="inline-action mt-1 mb-1 text-sm font-medium text-accent-text hover:underline"
                >
                  {messages.overview_insights_show_all({ count: notes.length })}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}
