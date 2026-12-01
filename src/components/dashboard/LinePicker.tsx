import { Link } from '@tanstack/react-router'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { LineKey } from '~/components/charts/PaceLine'
import { CategoryIcon, Icon } from '~/components/ui/Icon'
import { track } from '~/lib/analytics'
import { SPENDING_CATEGORIES } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import {
  atLimit,
  BALANCE_LINES,
  categoryLine,
  categoryOf,
  kindOf,
  lineMeta,
  selectionPhrase,
  toggleLine,
  TOTAL_LINES,
  type LineId,
  type Slot,
} from '~/lib/spending/lines'

/** Space between the trigger and the panel, the gutter kept from the screen's edges, and the panel's width. */
const GAP = 6
const EDGE = 16
const WIDTH = 320
const TALLEST = 440

type LinePickerProps = {
  dashboard: Dashboard
  value: LineId[]
  slots: Partial<Record<LineId, Slot>>
  onChange: (next: LineId[]) => void
}

/**
 * The chart's heading as the control: "How [all spending ▾] added up". The
 * bracketed words are a quiet trigger naming what the chart follows; it opens
 * a small non-modal panel of checkboxes, running totals in one group and
 * balances in the other, and every tick applies at once (there's no Done).
 *
 * The panel is a popover="auto" the trigger owns (popovertarget), so the
 * browser handles a press outside, Escape, putting focus back on the trigger
 * and tabbing from the trigger straight into the panel. It's rendered into
 * <body>, not inside the heading, so its words never join the heading's name.
 */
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
    const width = window.innerWidth < 640 ? window.innerWidth - EDGE * 2 : WIDTH
    // Phones keep a 16px gutter all round; larger screens can use more of their height.
    const edge = window.innerWidth < 640 ? EDGE : 8
    const below = floor - t.bottom - GAP - edge
    const above = t.top - GAP - edge
    // Before it shows, the panel can't be measured: assume it needs most of its room.
    const natural = panel.matches(':popover-open') ? panel.scrollHeight + (panel.offsetHeight - panel.clientHeight) : 300
    const up = natural > below && above > below
    panel.style.width = `${width}px`
    panel.style.left = `${Math.round(Math.max(EDGE, Math.min(t.left - 8, window.innerWidth - EDGE - width)))}px`
    panel.style.maxHeight = `${Math.floor(Math.min(TALLEST, up ? above : below))}px`
    // Anchored by its bottom edge when above, so its height needn't be known before it shows.
    panel.style.top = up ? 'auto' : `${Math.round(t.bottom + GAP)}px`
    panel.style.bottom = up ? `${Math.round(window.innerHeight - t.top + GAP)}px` : 'auto'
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

  // While open, follow the trigger as the page (or the phone's page scroller) moves.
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
    <Choice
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
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            <span id={hintId} hidden>
              Choose what the chart follows
            </span>
            {supported && (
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
                      <div className="pb-1">{categories.map((id) => row(id, <CategoryIcon category={categoryOf(id)!} className="size-6" />))}</div>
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

/** One line to tick, with its hint and, once it's on the chart, the colour it's drawn in. */
function Choice({
  id,
  checked,
  limited,
  slot,
  noteId,
  icon,
  onToggle,
}: {
  id: LineId
  checked: boolean
  limited: boolean
  slot: Slot | undefined
  noteId: string
  icon?: ReactNode
  onToggle: () => void
}) {
  const meta = lineMeta(id)
  return (
    <label
      className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-control px-2 py-1.5 hover:bg-surface sm:min-h-8 sm:py-1 ${limited ? 'text-foreground-muted' : ''}`}
    >
      <input
        type="checkbox"
        checked={checked}
        // Still focusable and announced, with the reason in the note below.
        aria-disabled={limited || undefined}
        aria-describedby={limited ? noteId : undefined}
        onChange={() => {
          if (!limited) onToggle()
        }}
        className="size-4 shrink-0 accent-[var(--color-accent)]"
      />
      {icon}
      {/* The hint follows on the same line, so the whole list fits a short laptop without scrolling. */}
      <span className="min-w-0 flex-1 truncate">
        <span className={limited ? '' : 'text-foreground'}>{meta.label}</span>
        {meta.hint && <span className="text-xs text-foreground-muted"> · {meta.hint}</span>}
      </span>
      {checked && slot !== undefined && <LineKey slot={slot} />}
    </label>
  )
}
