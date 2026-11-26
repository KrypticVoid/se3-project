import { useRef, type KeyboardEvent } from 'react'

type Tab<T extends string> = { id: T; label: string }

type TabListProps<T extends string> = {
  tabs: Tab<T>[]
  value: T
  onChange: (id: T) => void
  label: string
  /** Prefix for tab and panel ids, unique on the page. */
  idPrefix: string
  className?: string
  /** `segmented` fills the width (section switchers); `pill` is the compact in-card style. */
  variant?: 'segmented' | 'pill'
  /** When every tab shows its content in one shared panel, that panel's id. */
  panelId?: string
}

/**
 * WAI-ARIA tabs: one tab stop, arrow keys / Home / End move between tabs and
 * select them, and each tab points at its panel. Pair with `tabPanel(...)`.
 */
export function TabList<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
  className = '',
  variant = 'segmented',
  panelId,
}: TabListProps<T>) {
  const refs = useRef(new Map<T, HTMLButtonElement>())

  function onKeyDown(event: KeyboardEvent) {
    const index = tabs.findIndex((t) => t.id === value)
    const target = {
      ArrowRight: tabs[(index + 1) % tabs.length],
      ArrowLeft: tabs[(index - 1 + tabs.length) % tabs.length],
      Home: tabs[0],
      End: tabs.at(-1),
    }[event.key]
    if (!target) return
    event.preventDefault()
    onChange(target.id)
    refs.current.get(target.id)?.focus()
  }

  const base =
    variant === 'segmented'
      ? 'segmented-option flex-1'
      : 'min-h-8 rounded-[8px] px-2.5 text-xs font-semibold text-foreground-secondary hover:text-ink aria-selected:bg-card aria-selected:text-ink aria-selected:shadow-sm'

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={variant === 'segmented' ? `segmented flex ${className}` : `flex gap-0.5 rounded-control bg-surface p-0.5 ${className}`}
    >
      {tabs.map((tab) => {
        const selected = tab.id === value
        return (
          <button
            key={tab.id}
            ref={(node) => {
              if (node) refs.current.set(tab.id, node)
              else refs.current.delete(tab.id)
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.id}`}
            aria-controls={panelId ?? `${idPrefix}-panel-${tab.id}`}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={base}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

/** Props for a tab's panel. Pass `active: false` where the tabs aren't shown (e.g. wide screens show every panel). */
export function tabPanel(idPrefix: string, id: string, active = true) {
  return active ? { role: 'tabpanel' as const, id: `${idPrefix}-panel-${id}`, 'aria-labelledby': `${idPrefix}-tab-${id}` } : {}
}
