import type { KeyboardEvent } from 'react'
import type { PlanGroup } from '~/lib/spending/plan-words'
import type { PlanItem, PlanView } from './plan-items'
import { PlanListGroup } from './PlanListGroup'

/** Rows link to their detail, so Back and shared links work; arrow keys move between rows. */
export function PlanList({
  view,
  groups,
  selectedId,
  compact,
  onOpen,
  label,
}: {
  view: PlanView
  groups: PlanGroup<PlanItem>[]
  /** The row whose detail shows beside the list (large screens only). */
  selectedId?: string
  /** Phones: rows open a page of their own. */
  compact: boolean
  onOpen?: (id: string) => void
  label: string
}) {
  const needsLook = groups.some((group) => group.id === 'look')

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-plan-row]')]
    const at = rows.indexOf(document.activeElement as HTMLElement)
    if (at < 0) return
    event.preventDefault()
    rows[Math.max(0, Math.min(rows.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus()
  }

  return (
    <div role="group" aria-label={label} onKeyDown={onKeyDown} className="flex flex-col gap-4 lg:gap-5 lg:short:gap-4">
      {groups.map((group) => (
        <PlanListGroup
          key={group.id}
          view={view}
          group={group}
          selectedId={selectedId}
          compact={compact}
          onOpen={onOpen}
          // Phones keep the first screen for what needs a look; the rest is one tap away.
          startFolded={group.folded || (compact && group.id === 'track' && needsLook && group.rows.length >= 2)}
        />
      ))}
    </div>
  )
}
