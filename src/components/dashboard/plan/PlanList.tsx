import { Link } from '@tanstack/react-router'
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CategoryIcon, Icon, type IconName } from '~/components/ui/Icon'
import type { Category } from '~/lib/spending/categories'
import type { PlanGroup, Tone } from '~/lib/spending/plan-words'

export type PlanView = 'budgets' | 'goals'

/** One row of the list: what it is, and how it's going in a few words. */
export type PlanItem = { id: string; name: string; word: string; tone: Tone; chip: Category | IconName }

/** Only what needs a look gets colour, and only in its words. */
export const TONE_TEXT: Record<Tone, string> = { over: 'text-danger-text', warn: 'text-warning-text', quiet: 'text-foreground-muted' }

/** A category's pastel chip, or a plain one with an icon for budgets without a category. */
export function PlanChip({ chip, className = 'size-8' }: { chip: Category | IconName; className?: string }) {
  if (chip === 'flag')
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-control bg-surface text-ink ${className}`}>
        <Icon name="flag" className="size-[55%]" />
      </span>
    )
  return <CategoryIcon category={chip as Category} className={className} />
}

/**
 * The budgets or goals as quiet rows under plain group labels ("Needs a look",
 * "On track", …). Each row is a link to its own detail, so the browser's Back
 * and a shared link both work. On large screens picking a row swaps the detail
 * beside the list in place (no history entry); on phones it opens the detail
 * as a page of its own. Finished ones fold away; on phones, so do the rows on
 * track when something needs a look, so the first screen shows what matters.
 * Up and down arrows move between rows.
 */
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
  const needsLook = groups.some((g) => g.id === 'look')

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
        <Group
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

function Group({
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
  const [open, setOpen] = useState(() => !startFolded || group.rows.some((r) => r.id === selectedId))
  const foldable = startFolded
  const count = group.rows.length
  const foldText = open ? group.label : group.id === 'track' ? `${count} more on track` : `${group.label} (${count})`

  return (
    <section aria-labelledby={`${id}-label`}>
      {foldable ? (
        <button
          type="button"
          id={`${id}-label`}
          aria-expanded={open}
          aria-controls={`${id}-rows`}
          onClick={() => setOpen((v) => !v)}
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
            <Row view={view} item={item} selected={!compact && item.id === selectedId} compact={compact} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Row({ view, item, selected, compact, onOpen }: { view: PlanView; item: PlanItem; selected: boolean; compact: boolean; onOpen?: (id: string) => void }): ReactNode {
  return (
    <Link
      to="/dashboard/budgets"
      search={(prev) => ({ ...prev, view, id: item.id })}
      // Large screens: picking a row is a selection, not a page, so Back still leaves the page.
      replace={!compact}
      resetScroll={compact}
      data-plan-row=""
      aria-current={selected ? 'true' : undefined}
      onClick={() => onOpen?.(item.id)}
      className="-mx-3 flex h-12 items-center gap-3 rounded-control border border-transparent px-3 transition-colors duration-150 hover:bg-glass focus-visible:outline-offset-0 aria-[current=true]:border-glass-line aria-[current=true]:bg-glass aria-[current=true]:shadow-[0_1px_2px_rgb(28_37_80/0.06)] lg:short:h-11"
    >
      <PlanChip chip={item.chip} />
      <span className="min-w-0 flex-1 truncate text-[0.9375rem] text-foreground">{item.name}</span>
      <span className={`num shrink-0 text-sm ${TONE_TEXT[item.tone]}`}>{item.word}</span>
      {compact && <Icon name="chevron-right" className="-mr-1 size-4 shrink-0 text-foreground-muted" />}
    </Link>
  )
}
