import { Link } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CategoryIcon } from '~/components/ui/CategoryIcon'
import { Icon } from '~/components/ui/Icon'
import { track } from '~/lib/analytics'
import { SPENDING_CATEGORIES } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import {
  atLimit,
  BALANCE_LINES,
  categoryLine,
  categoryOf,
  kindOf,
  selectionPhrase,
  toggleLine,
  TOTAL_LINES,
  type LineId,
  type Slot,
} from '~/lib/spending/chart-lines'
import { LineChoice } from './LineChoice'

const PANEL_GAP = 6
const SCREEN_EDGE = 16
const PANEL_WIDTH = 320
const PANEL_MAX_HEIGHT = 440

type LinePickerProps = {
  dashboard: Dashboard
  value: LineId[]
  slots: Partial<Record<LineId, Slot>>
  onChange: (next: LineId[]) => void
}

/** The chart heading's control, "How [all spending ▾] added up", opening a non-modal panel of lines. */
export function LinePicker({ dashboard: d, value, slots, onChange }: LinePickerProps) {
  const panelId = useId()
  const hintId = useId()
  const noteId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  // Read by the native toggle listeners, which outlive a render.
  const valueRef = useRef(value)
  valueRef.current = value
  const openedWith = useRef('')

  const available = d.series.lines
  const totals = TOTAL_LINES.filter((id) => available[id])
  const balances = BALANCE_LINES.filter((id) => available[id])
  // Biggest this period first, then the ones only the period before had.
  const categories = [
    ...d.categories.map((c) => categoryLine(c.category)),
    ...SPENDING_CATEGORIES.map(categoryLine).filter((id) => !d.categories.some((c) => categoryLine(c.category) === id)),
  ].filter((id) => available[id])
  const full = value.length >= 3

  /** Under the trigger, or above it when there's more room there; full width on a phone. */
  function place() {
    const trigger = triggerRef.current
    const panel = panelRef.current
    if (!trigger || !panel) return
    const t = trigger.getBoundingClientRect()
    // On phones the page scrolls in a frame above the tab bar: stay inside it.
    const floor = Math.min(window.innerHeight, trigger.closest('[data-page-scroller]')?.getBoundingClientRect().bottom ?? Infinity)
    if (t.bottom < 0 || t.top > floor) {
      panel.hidePopover?.()
      return
    }
    const width = window.innerWidth < 640 ? window.innerWidth - SCREEN_EDGE * 2 : PANEL_WIDTH
    // Phones keep a 16px gutter all round; larger screens can use more of their height.
    const edge = window.innerWidth < 640 ? SCREEN_EDGE : 8
    const below = floor - t.bottom - PANEL_GAP - edge
    const above = t.top - PANEL_GAP - edge
    // Before it shows, the panel can't be measured: assume it needs most of its room.
    const natural = panel.matches(':popover-open') ? panel.scrollHeight + (panel.offsetHeight - panel.clientHeight) : 300
    const up = natural > below && above > below
    panel.style.width = `${width}px`
    panel.style.left = `${Math.round(Math.max(SCREEN_EDGE, Math.min(t.left - 8, window.innerWidth - SCREEN_EDGE - width)))}px`
    panel.style.maxHeight = `${Math.floor(Math.min(PANEL_MAX_HEIGHT, up ? above : below))}px`
    // Anchored by its bottom edge when above, so its height needn't be known before it shows.
    panel.style.top = up ? 'auto' : `${Math.round(t.bottom + PANEL_GAP)}px`
    panel.style.bottom = up ? `${Math.round(window.innerHeight - t.top + PANEL_GAP)}px` : 'auto'
  }

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const onBeforeToggle = (event: Event) => {
      if ((event as ToggleEvent).newState !== 'open') return
      place()
      // Again once it's open and measurable, before it paints.
      requestAnimationFrame(place)
      openedWith.current = valueRef.current.join(',')
      setCategoriesOpen(valueRef.current.some((id) => categoryOf(id) !== null))
    }
    const onToggle = (event: Event) => {
      const opened = (event as ToggleEvent).newState === 'open'
      setOpen(opened)
      // One event per visit to the panel, not per tick; only the kind, never the lines.
      if (!opened && valueRef.current.join(',') !== openedWith.current) {
        track('chart_lines_changed', { kind: kindOf(valueRef.current[0] ?? 'spent') === 'balance' ? 'balances' : 'totals' })
      }
    }
    panel.addEventListener('beforetoggle', onBeforeToggle)
    panel.addEventListener('toggle', onToggle)
    return () => {
      panel.removeEventListener('beforetoggle', onBeforeToggle)
      panel.removeEventListener('toggle', onToggle)
    }
  }, [])

  // While open, follow the trigger as the page (or a phone's page scroller) moves.
  useEffect(() => {
    if (!open) return
    const onScroll = (event: Event) => {
      if (event.target !== panelRef.current) place()
    }
    window.addEventListener('resize', place)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  const row = (id: LineId, icon?: ReactNode) => (
    <LineChoice
      key={id}
      id={id}
      checked={value.includes(id)}
      limited={atLimit(value, id)}
      slot={slots[id]}
      noteId={noteId}
      icon={icon}
      onToggle={() => onChange(toggleLine(value, id))}
    />
  )

  const supported = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={panelId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        aria-describedby={hintId}
        className="inline-select select-trigger min-w-0"
      >
        <span className="min-w-0 truncate">{selectionPhrase(value)}</span>
        <Icon name="chevron-down" className={`select-chevron ${open ? 'rotate-180' : ''}`} />
      </button>
      {/* In <body>, so the panel's words never join the heading's accessible name. */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            <span id={hintId} hidden>
              Choose what the chart follows
            </span>
            {supported && (
              // popover="auto" owned by the trigger: the browser handles outside press, Escape and focus return.
              <div
                ref={panelRef}
                id={panelId}
                popover="auto"
                role="dialog"
                aria-label="What the chart follows"
                className="fixed inset-auto z-60 m-0 overflow-y-auto overscroll-contain rounded-[14px] border border-border-light bg-card p-2 text-sm text-foreground shadow-[var(--shadow-pop)] transition-[opacity,translate] duration-150 ease-out [scrollbar-width:thin] starting:-translate-y-1 starting:opacity-0 motion-reduce:transition-none"
              >
                <fieldset>
                  <legend className="px-2 pt-1 pb-1.5 text-xs text-foreground-muted">Added up over the period</legend>
                  {totals.map((id) => row(id))}
                  {categories.length > 0 && (
                    <details open={categoriesOpen} onToggle={(event) => setCategoriesOpen(event.currentTarget.open)} className="group">
                      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2.5 rounded-control px-2 text-foreground-secondary select-none hover:bg-surface sm:min-h-8 [&::-webkit-details-marker]:hidden">
                        <Icon name="chevron-right" className="size-4 shrink-0 text-foreground-muted transition-transform duration-150 group-open:rotate-90" />
                        A category
                      </summary>
                      <div className="pb-1">
                        {categories.map((id) => {
                          const category = categoryOf(id)
                          return category && row(id, <CategoryIcon category={category} className="size-6" />)
                        })}
                      </div>
                    </details>
                  )}
                </fieldset>

                <div aria-hidden="true" className="mx-2 my-1.5 h-px bg-border-light" />
                <fieldset>
                  <legend className="px-2 pt-1 pb-1.5 text-xs text-foreground-muted">Balances, shown on their own</legend>
                  {balances.map((id) => row(id))}
                  {balances.length < 2 && (
                    <p className="px-2 pt-0.5 pb-1.5 text-xs leading-relaxed text-foreground-secondary">
                      {balances.length === 0 ? (
                        <>
                          Track a{' '}
                          <Link to="/dashboard/budgets" search={{ create: 'debt' }} className="text-accent-text hover:underline">
                            debt
                          </Link>{' '}
                          or a{' '}
                          <Link to="/dashboard/budgets" search={{ create: 'save' }} className="text-accent-text hover:underline">
                            savings goal
                          </Link>{' '}
                          to follow it here.
                        </>
                      ) : balances[0] === 'owed' ? (
                        <>
                          <Link to="/dashboard/budgets" search={{ create: 'save' }} className="text-accent-text hover:underline">
                            Start a savings goal
                          </Link>{' '}
                          to follow it here too.
                        </>
                      ) : (
                        <>
                          <Link to="/dashboard/budgets" search={{ create: 'debt' }} className="text-accent-text hover:underline">
                            Track a debt
                          </Link>{' '}
                          to follow it here too.
                        </>
                      )}
                    </p>
                  )}
                </fieldset>

                <p id={noteId} aria-live="polite" className="px-2 pt-1 pb-0.5 text-xs text-foreground-muted">
                  {full ? 'Up to three lines at once. Untick one to swap.' : ''}
                </p>
              </div>
            )}
          </>,
          document.body,
        )}
    </>
  )
}
