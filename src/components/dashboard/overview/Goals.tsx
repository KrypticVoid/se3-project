import { Link } from '@tanstack/react-router'
import { Icon } from '~/components/ui/Icon'
import { useMediaQuery } from '~/hooks/useMediaQuery'
import { goalWords } from '~/lib/spending/plan-words'
import * as messages from '~/paraglide/messages.js'
import { PLAN_TONE_TEXT } from '../plan/plan-classes'
import { PaneHeading } from './PaneHeading'
import type { PaneProps } from './pane-props'
import { ROOMY } from './roomy'

// tap-row: a full 44px tall target on touch screens.
const CARD_LINK = 'tap-row inline-flex min-h-9 items-center gap-1 rounded-control px-2 -mx-2 text-sm font-medium text-accent-text hover:bg-accent-bg'

export function Goals({ dashboard, className = '' }: PaneProps) {
  // One running late comes first, as on Budgets & goals, so it's never the one left off.
  const late = (goal: (typeof dashboard.goals)[number]) => (goalWords(goal, dashboard.asOf).tone === 'warn' ? 0 : 1)
  const open = dashboard.goals.filter((goal) => goal.remaining > 0).sort((a, b) => late(a) - late(b))
  const shown = open.slice(0, useMediaQuery(ROOMY) ? 4 : 3)

  return (
    <section aria-labelledby="goals-title" className={`min-w-0 flex-col ${className}`}>
      <PaneHeading
        id="goals-title"
        action={
          <Link to="/dashboard/budgets" search={{ view: 'goals' }} className={CARD_LINK}>
            {open.length > shown.length
              ? messages.overview_goals_all({ count: open.length })
              : open.length
                ? messages.overview_goals_open()
                : messages.overview_goals_start()}{' '}
            <Icon name="arrow-right" className="size-4" />
          </Link>
        }
      >
        {messages.overview_goals_title()}
      </PaneHeading>

      {shown.length === 0 ? (
        <p className="mt-1 text-sm leading-relaxed text-foreground-secondary">{messages.overview_goals_empty()}</p>
      ) : (
        <ul className="mt-1 flex flex-col">
          {shown.map((row) => {
            const words = goalWords(row, dashboard.asOf)
            return (
              <li key={row.goal.id}>
                <Link
                  to="/dashboard/budgets"
                  search={{ view: 'goals', id: row.goal.id }}
                  className="tap-row -mx-2 flex min-h-10 items-center justify-between gap-3 rounded-control px-2 transition-colors hover:bg-glass"
                >
                  <span className="min-w-0 truncate text-md text-foreground">{row.goal.name}</span>
                  <span className={`num shrink-0 text-sm ${PLAN_TONE_TEXT[words.tone]}`}>{words.word}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
