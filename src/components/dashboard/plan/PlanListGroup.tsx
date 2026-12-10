import { useId, useState } from 'react'
import { Icon } from '~/components/ui/Icon'
import type { PlanGroup } from '~/lib/spending/plan-words'
import * as messages from '~/paraglide/messages.js'
import type { PlanItem, PlanView } from './plan-items'
import { PlanListRow } from './PlanListRow'

export function PlanListGroup({
  view,
  group,
  selectedId,
  compact,
  onOpen,
  startFolded,
}: {
  view: PlanView
  group: PlanGroup<PlanItem>
  selectedId?: string
  compact: boolean
  onOpen?: (id: string) => void
  startFolded: boolean
}) {
  const id = useId()
  // The detail's row is never hidden in a fold.
  const [open, setOpen] = useState(() => !startFolded || group.rows.some((row) => row.id === selectedId))
  const foldable = startFolded
  const count = group.rows.length
  const foldText = open ? group.label : group.id === 'track' ? messages.plan_list_fold_track({ count }) : messages.plan_list_fold_count({ label: group.label, count })

  return (
    <section aria-labelledby={`${id}-label`}>
      {foldable ? (
        <button
          type="button"
          id={`${id}-label`}
          aria-expanded={open}
          aria-controls={`${id}-rows`}
          onClick={() => setOpen((wasOpen) => !wasOpen)}
          className="-mx-1 flex min-h-8 items-center gap-1 rounded-control px-1 text-sm text-foreground-secondary hover:text-ink"
        >
          {foldText}
          <Icon name="chevron-down" className={`size-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>
      ) : (
        <h3 id={`${id}-label`} className="text-xs text-foreground-muted">
          {group.label}
        </h3>
      )}
      <ul id={`${id}-rows`} hidden={!open} className="mt-1 flex flex-col">
        {group.rows.map((item) => (
          <li key={item.id}>
            <PlanListRow view={view} item={item} selected={!compact && item.id === selectedId} compact={compact} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  )
}
