import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Icon } from '~/components/ui/Icon'
import { PLAN_TONE_TEXT } from './plan-classes'
import type { PlanItem, PlanView } from './plan-items'
import { PlanChip } from './PlanChip'

export function PlanListRow({
  view,
  item,
  selected,
  compact,
  onOpen,
}: {
  view: PlanView
  item: PlanItem
  selected: boolean
  compact: boolean
  onOpen?: (id: string) => void
}): ReactNode {
  return (
    <Link
      to="/dashboard/budgets"
      search={(previous) => ({ ...previous, view, id: item.id })}
      // Large screens: picking a row is a selection, not a page, so Back still leaves the page.
      replace={!compact}
      resetScroll={compact}
      data-plan-row=""
      aria-current={selected ? 'true' : undefined}
      onClick={() => onOpen?.(item.id)}
      className="-mx-3 flex h-12 items-center gap-3 rounded-control border border-transparent px-3 transition-colors duration-150 hover:bg-glass focus-visible:outline-offset-0 aria-[current=true]:border-glass-line aria-[current=true]:bg-glass aria-[current=true]:shadow-[0_1px_2px_rgb(28_37_80/0.06)] lg:short:h-11"
    >
      <PlanChip chip={item.chip} />
      <span className="min-w-0 flex-1 truncate text-md text-foreground">{item.name}</span>
      <span className={`num shrink-0 text-sm ${PLAN_TONE_TEXT[item.tone]}`}>{item.word}</span>
      {compact && <Icon name="chevron-right" className="-mr-1 size-4 shrink-0 text-foreground-muted" />}
    </Link>
  )
}
