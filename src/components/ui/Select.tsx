import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useDismiss } from '~/hooks/useDismiss'
import { Icon } from './Icon'

export type SelectOption<T extends string = string> = {
  value: T
  label: string
  /** Before the label, in the list and on the closed control. */
  icon?: ReactNode
}

/** `field`: a form control; `inline`: a word in a sentence; `quiet`: borderless until hovered. */
type Variant = 'field' | 'inline' | 'quiet'

type SelectProps<T extends string> = {
  value: T
  options: readonly SelectOption<T>[]
  onChange: (value: T) => void
  id?: string
  /** Names the list of options (defaults to aria-label). */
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

// The gap to the control, the margin from the viewport edge, and the tallest the list grows.
const GAP = 6
const EDGE = 8
const MAX_HEIGHT = 320

const isPrintable = (event: KeyboardEvent) => event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey

/** A select-only combobox; the list is a manual popover, above dialogs yet not made inert by a modal. */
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

  const selectedIndex = options.findIndex((option) => option.value === value)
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

  // Type-ahead: quick letters build a prefix; repeating one letter cycles through its matches.
  function match(char: string, from: number) {
    const now = Date.now()
    const typing = typed.current
    typing.text = now - typing.at > 700 ? char.toLowerCase() : typing.text + char.toLowerCase()
    typing.at = now
    const cycling = typing.text.length > 1 && [...typing.text].every((character) => character === typing.text[0])
    const search = cycling ? typing.text.charAt(0) : typing.text
    const start = search.length === 1 ? from + 1 : from
    for (let step = 0; step < options.length; step++) {
      const i = (start + step) % options.length
      if (options[i]?.label.toLowerCase().startsWith(search)) return i
    }
    return -1
  }

  const place = useCallback(() => {
    const trigger = triggerRef.current
    const list = listRef.current
    if (!trigger || !list) return
    const triggerRect = trigger.getBoundingClientRect()
    if (triggerRect.bottom < 0 || triggerRect.top > window.innerHeight) {
      setOpen(false)
      return
    }
    list.style.minWidth = `${Math.round(triggerRect.width)}px`
    const natural = list.scrollHeight + (list.offsetHeight - list.clientHeight)
    const below = window.innerHeight - triggerRect.bottom - GAP - EDGE
    const above = triggerRect.top - GAP - EDGE
    const up = natural > below && above > below
    const height = Math.min(natural, MAX_HEIGHT, up ? above : below)
    list.style.maxHeight = `${Math.floor(height)}px`
    list.style.top = `${Math.round(up ? triggerRect.top - GAP - height : triggerRect.bottom + GAP)}px`
    list.style.left = `${Math.round(Math.max(EDGE, Math.min(triggerRect.left, window.innerWidth - EDGE - list.offsetWidth)))}px`
    list.dataset.side = up ? 'top' : 'bottom'
  }, [])

  // Into the top layer and into position before the browser paints.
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
    window.addEventListener('resize', place)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [open, place])
  useDismiss(open, [listRef, triggerRef], () => setOpen(false), { capture: true })

  // Keeps the highlighted option in view without scrolling anything else.
  useEffect(() => {
    const list = listRef.current
    const option = open ? document.getElementById(`${autoId}-option-${active}`) : null
    if (!list || !option) return
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight
    }
  }, [open, active, autoId])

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
        // Closes the list only, not a dialog around it.
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        return
      case 'Tab':
        // Chooses and lets focus move on, like a native select.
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
          // Safari doesn't focus buttons on click; the keys and blur handling need focus.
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
        // A press in the list mustn't take focus from the control, which would close it.
        onPointerDown={(event) => event.preventDefault()}
      >
        {/* Only while open, so a table of dropdowns doesn't carry every option of every row. */}
        {open &&
          options.map((option, i) => (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- keys stay on the control
            <div
              key={option.value}
              id={optionId(i)}
              role="option"
              aria-selected={option.value === value}
              data-active={i === active || undefined}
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
