import { useMemo, useState, type KeyboardEvent } from 'react'
import { FieldError } from '~/components/ui/FieldError'
import { CategoryIcon } from '~/components/ui/CategoryIcon'
import { formatMoney } from '~/lib/money'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import { matchMerchants, type MerchantHint } from '~/lib/spending/classify'
import * as messages from '~/paraglide/messages.js'
import { MAX_MERCHANT } from './quick-add-flow'
import { ANSWERS } from './step-classes'
import { FOCUS_HERE } from './step-focus'

/** An ARIA combobox suggesting places from the customer's own history, listed below it. */
export function MerchantField({
  id,
  placeholder,
  value,
  onChange,
  merchants,
  onPick,
  error,
}: {
  id: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  merchants: MerchantHint[]
  onPick: (hint: MerchantHint) => void
  error?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const options = useMemo(() => matchMerchants(value, merchants, 4), [value, merchants])
  const showList = open && options.length > 0 && !(options.length === 1 && options[0]?.merchant === value)
  const listId = `${id}-list`

  function pick(hint: MerchantHint) {
    onPick(hint)
    setOpen(false)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!showList) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    } else if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
      const hint = options[active]
      if (hint) {
        // Picks the suggestion instead of moving on to the next question.
        event.preventDefault()
        pick(hint)
      }
    } else if (event.key === 'Escape') {
      // Closes the list, not the dialog.
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <>
      <input
        id={id}
        {...FOCUS_HERE}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        autoComplete="off"
        enterKeyHint="next"
        maxLength={MAX_MERCHANT}
        placeholder={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
          setActive(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
        className={`field-input h-14 text-lg ${ANSWERS}`}
      />
      <FieldError id={`${id}-error`} message={error} />
      {showList && (
        <ul id={listId} role="listbox" aria-label={messages.quick_add_merchant_suggestions_label()} className="mt-2 flex flex-col gap-0.5">
          {options.map((hint, i) => (
            <li
              key={hint.merchant}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => {
                event.preventDefault()
                pick(hint)
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-control px-2.5 py-2 ${i === active ? 'bg-surface' : ''}`}
            >
              <CategoryIcon category={hint.category} className="size-9" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-md text-ink">{hint.merchant}</span>
                <span className="block truncate text-sm text-foreground-muted">
                  {CATEGORY_LABELS[hint.category]} · {messages.quick_add_merchant_times({ count: hint.count })}
                </span>
              </span>
              <span className="num shrink-0 text-sm text-foreground-muted">{messages.quick_add_merchant_last_amount({ amount: formatMoney(hint.lastAmount) })}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
