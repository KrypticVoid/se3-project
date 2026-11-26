import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Icon } from './Icon'

export type SelectOption<T extends string = string> = {
  value: T
  label: string
  /** Shown before the label, in the list and on the closed control (e.g. a category icon). */
  icon?: ReactNode
}

/**
 * Trigger styles, so every dropdown in the app looks the same:
 * - field   a form control (the shared .field-input)
 * - inline  a word in a sentence: "Showing [this month ▾]"
 * - quiet   borderless until hovered, for rows in tables and lists
 */
type Variant = 'field' | 'inline' | 'quiet'

type SelectProps<T extends string> = {
  value: T
  options: readonly SelectOption<T>[]
  onChange: (value: T) => void
  /** Id for the control, so a <label htmlFor> can name it. */
  id?: string
  /** Names the list of options for screen readers (defaults to aria-label). */
  label?: string
  variant?: Variant
  size?: 'sm' | 'md'
  className?: string
  disabled?: boolean
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

const TRIGGER: Record<Variant, string> = {
  field: 'field-input select-trigger',
  inline: 'inline-select select-trigger',
  quiet: 'select-quiet select-trigger',
}

/** Space between the control and its list, the margin kept from the viewport edge, and the tallest the list grows. */
const GAP = 6
const EDGE = 8
const MAX_HEIGHT = 320

const isPrintable = (e: KeyboardEvent) => e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey

/**
 * A select-only combobox (WAI-ARIA pattern) whose list drops down from the
 * control itself, styled like the rest of the app in both themes.
 *
 * Focus never leaves the control: the highlighted option is announced through
 * aria-activedescendant. The list is a manual popover, so it sits in the top
 * layer, above dialogs and outside any scrolling or clipping container, while
 * staying in the control's subtree (it isn't made inert by a modal dialog).
 * It opens below the control, or above it when there's more room there, and
 * follows the control when the page or a panel scrolls.
 *
 * Keys: Down/Up/Enter/Space open; then Up/Down, Home/End and Page Up/Down move,
 * typing jumps to a matching option, Enter/Space or Tab choose, Escape closes
 * without changing anything.
 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  id,
  label,
  variant = 'field',
  size = 'md',
  className = '',
  disabled = false,
  ...aria
}: SelectProps<T>) {
  const autoId = useId()
  const triggerId = id ?? `${autoId}-control`
  const listId = `${autoId}-list`
  const optionId = (i: number) => `${autoId}-option-${i}`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const typed = useRef({ text: '', at: 0 })
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const selectedIndex = options.findIndex((o) => o.value === value)
  const selected = options[selectedIndex]
  const last = options.length - 1

  function openAt(index: number) {
    if (disabled || options.length === 0) return
    setActive(Math.max(0, Math.min(last, index)))
    setOpen(true)
  }

  function choose(index: number) {
    setOpen(false)
    const option = options[index]
    if (option && option.value !== value) onChange(option.value)
  }

  /** Type-ahead: letters typed in quick succession build a prefix; repeating one letter cycles through its matches. */
  function match(char: string, from: number) {
    const now = Date.now()
    const t = typed.current
    t.text = now - t.at > 700 ? char.toLowerCase() : t.text + char.toLowerCase()
    t.at = now
    const cycling = t.text.length > 1 && [...t.text].every((c) => c === t.text[0])
    const search = cycling ? t.text[0]! : t.text
    const start = search.length === 1 ? from + 1 : from
    for (let k = 0; k < options.length; k++) {
      const i = (start + k) % options.length
      if (options[i]!.label.toLowerCase().startsWith(search)) return i
    }
    return -1
  }

  /** Below the control, or above it when that side has more room; kept inside the viewport. */
  const place = useCallback(() => {
    const trigger = triggerRef.current
    const list = listRef.current
    if (!trigger || !list) return
    const t = trigger.getBoundingClientRect()
    if (t.bottom < 0 || t.top > window.innerHeight) {
      setOpen(false)
      return
    }
    list.style.minWidth = `${Math.round(t.width)}px`
    const natural = list.scrollHeight + (list.offsetHeight - list.clientHeight)
    const below = window.innerHeight - t.bottom - GAP - EDGE
    const above = t.top - GAP - EDGE
    const up = natural > below && above > below
    const height = Math.min(natural, MAX_HEIGHT, up ? above : below)
    list.style.maxHeight = `${Math.floor(height)}px`
    list.style.top = `${Math.round(up ? t.top - GAP - height : t.bottom + GAP)}px`
    list.style.left = `${Math.round(Math.max(EDGE, Math.min(t.left, window.innerWidth - EDGE - list.offsetWidth)))}px`
    list.dataset.side = up ? 'top' : 'bottom'
  }, [])

  // Into the top layer (or out of it) and into position, before the browser paints.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const popover = typeof list.showPopover === 'function'
    if (open) {
      if (popover && !list.matches(':popover-open')) list.showPopover()
      place()
    } else if (popover && list.matches(':popover-open')) {
      list.hidePopover()
    }
  }, [open, place])

  // While open: follow the control, and close on a press anywhere else.
  useEffect(() => {
    if (!open) return
    const onScroll = (event: Event) => {
      if (event.target !== listRef.current) place()
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (!listRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false)
    }
    window.addEventListener('resize', place)
    document.addEventListener('scroll', onScroll, true)
    document.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('pointerdown', onPointer, true)
    }
  }, [open, place])

  // Keep the highlighted option in view inside the list (without scrolling anything else).
  useEffect(() => {
    const list = listRef.current
    const option = open ? (document.getElementById(optionId(active)) as HTMLElement | null) : null
    if (!list || !option) return
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight
    }
    // optionId only depends on the stable useId value, so open and active are the real inputs.
  }, [open, active])

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const move = (index: number) => {
      event.preventDefault()
      setActive(Math.max(0, Math.min(last, index)))
    }
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        openAt(selectedIndex < 0 ? 0 : selectedIndex)
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        openAt(event.key === 'Home' ? 0 : last)
      } else if (isPrintable(event)) {
        // Handled here, so app shortcuts (N for Add) never see the letter.
        event.preventDefault()
        event.stopPropagation()
        const found = match(event.key, selectedIndex)
        openAt(found >= 0 ? found : Math.max(0, selectedIndex))
      }
      return
    }
    switch (event.key) {
      case 'ArrowDown':
        return move(active + 1)
      case 'ArrowUp':
        if (event.altKey) {
          event.preventDefault()
          return choose(active)
        }
        return move(active - 1)
      case 'Home':
        return move(0)
      case 'End':
        return move(last)
      case 'PageDown':
        return move(active + 10)
      case 'PageUp':
        return move(active - 10)
      case 'Enter':
      case ' ':
        event.preventDefault()
        return choose(active)
      case 'Escape':
        // Close the list only: the dialog around it, if any, stays open.
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        return
      case 'Tab':
        // Choose and let focus move on, like a native select.
        return choose(active)
      default:
        if (isPrintable(event)) {
          event.preventDefault()
          event.stopPropagation()
          const found = match(event.key, active)
          if (found >= 0) setActive(found)
        }
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={triggerId}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-label={aria['aria-label']}
        aria-labelledby={aria['aria-labelledby']}
        aria-describedby={aria['aria-describedby']}
        aria-invalid={aria['aria-invalid'] || undefined}
        disabled={disabled}
        className={`${TRIGGER[variant]} ${size === 'sm' ? 'select-sm' : ''} ${className}`}
        onClick={() => {
          // Safari doesn't focus buttons on click; the keys and blur handling need focus here.
          triggerRef.current?.focus()
          if (open) setOpen(false)
          else openAt(selectedIndex < 0 ? 0 : selectedIndex)
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      >
        {selected?.icon}
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? ''}</span>
        <Icon name="chevron-down" className={`select-chevron ${open ? 'rotate-180' : ''}`} />
      </button>
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        popover="manual"
        aria-label={label ?? aria['aria-label']}
        data-open={open || undefined}
        className="select-list"
        // Pressing in the list must not take focus from the control (that would close it).
        onPointerDown={(event) => event.preventDefault()}
      >
        {options.map((option, i) => (
          <div
            key={option.value}
            id={optionId(i)}
            role="option"
            aria-selected={option.value === value}
            data-active={(open && i === active) || undefined}
            className="select-option"
            onPointerMove={() => setActive(i)}
            onClick={() => choose(i)}
          >
            {option.icon}
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {option.value === value && <Icon name="check" className="size-4 shrink-0 text-accent-text" />}
          </div>
        ))}
      </div>
    </>
  )
}
