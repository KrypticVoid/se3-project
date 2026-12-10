import { useCallback, useRef, type ChangeEvent, type ClipboardEvent, type InputHTMLAttributes, type KeyboardEvent, type Ref } from 'react'
import { CURRENCY_SIGN, MAX_AMOUNT_CENTS, parseMoneyInput, sanitizeMoneyEdit, tidyMoneyInput } from '~/lib/money'

/** 'edited' when the person changed the text; 'tidied' when leaving the field only regrouped it. */
export type MoneyChange = 'edited' | 'tidied'

export type MoneyInputProps = {
  /** The text in the field, kept by the parent ("1 234,50"). */
  value: string
  /** `cents` is null while the text isn't an amount, or is over `max`. */
  onValueChange: (text: string, cents: number | null, how: MoneyChange) => void
  /** 'hero' is the one big amount of a flow; 'field' sits in a form with other fields. */
  size?: 'hero' | 'field'
  max?: number
  id?: string
  name?: string
  invalid?: boolean
  describedBy?: string
  autoFocus?: boolean
  placeholder?: string
  /** On the wrapper; `inputClassName` goes on the input. */
  className?: string
  inputClassName?: string
  inputRef?: Ref<HTMLInputElement>
  /** Enter pressed in the field, instead of submitting a surrounding form. */
  onEnter?: () => void
  /** Something typed or pasted was left out (a letter, a sign, a third decimal). */
  onFiltered?: () => void
  [data: `data-${string}`]: string | undefined
} & Pick<InputHTMLAttributes<HTMLInputElement>, 'aria-label' | 'aria-labelledby' | 'enterKeyHint' | 'onBlur'>

// Phones force inputs to 16px with !important (no iOS zoom); only an inline !important outranks it.
const bigText = (input: HTMLInputElement) => input.style.setProperty('font-size', '2.25rem', 'important')

const SIZES = {
  hero: {
    prefix: 'left-4 font-display text-3xl',
    input: 'h-16 pl-11 font-display text-4xl font-normal',
  },
  field: {
    prefix: 'left-3.5 text-md',
    input: 'pl-8',
  },
} as const

/** An amount in rands: only digits, one decimal mark and two decimals ever get in; grouped on blur. */
export function MoneyInput({
  value,
  onValueChange,
  size = 'field',
  max = MAX_AMOUNT_CENTS,
  id,
  name,
  invalid,
  describedBy,
  autoFocus,
  placeholder = '0,00',
  className = '',
  inputClassName = '',
  inputRef,
  onEnter,
  onFiltered,
  onBlur,
  ...rest
}: MoneyInputProps) {
  const own = useRef<HTMLInputElement | null>(null)
  const look = SIZES[size]

  const setRef = useCallback(
    (node: HTMLInputElement | null) => {
      own.current = node
      if (node && size === 'hero') bigText(node)
      if (typeof inputRef === 'function') inputRef(node)
      else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = node
    },
    [inputRef, size],
  )

  const centsOf = (text: string) => parseMoneyInput(text, { max, allowZero: true }).cents

  // Sets the text now, so nothing flashes, with the caret where it belongs.
  const apply = (input: HTMLInputElement, text: string, caret: number) => {
    if (input.value !== text) input.value = text
    if (document.activeElement === input) input.setSelectionRange(caret, caret)
  }

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const raw = input.value
    const edit = sanitizeMoneyEdit(raw, value, input.selectionStart ?? raw.length)
    if (edit.text !== raw) apply(input, edit.text, edit.caret)
    onValueChange(edit.text, centsOf(edit.text), 'edited')
    if (edit.filtered) onFiltered?.()
  }

  // A formatted amount pasted over the whole field is read as one, so thousands marks aren't decimals.
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const pasted = event.clipboardData.getData('text')
    const from = input.selectionStart ?? value.length
    const to = input.selectionEnd ?? value.length
    const whole = value.trim() === '' || (from === 0 && to === value.length)
    if (!whole) return
    const edit = sanitizeMoneyEdit(pasted, '', pasted.length)
    event.preventDefault()
    apply(input, edit.text, edit.text.length)
    onValueChange(edit.text, centsOf(edit.text), 'edited')
    if (edit.filtered) onFiltered?.()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && onEnter && !event.nativeEvent.isComposing) {
      event.preventDefault()
      onEnter()
    }
  }

  return (
    <div className={`relative ${className}`}>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-foreground-muted ${look.prefix}`}
      >
        {CURRENCY_SIGN}
      </span>
      <input
        {...rest}
        ref={setRef}
        id={id}
        name={name}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          // The field's own value: the last edit may not have rendered yet.
          const current = event.currentTarget.value
          const tidy = tidyMoneyInput(current)
          if (tidy !== current) onValueChange(tidy, centsOf(tidy), 'tidied')
          onBlur?.(event)
        }}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`field-input num ${look.input} ${inputClassName}`}
      />
    </div>
  )
}
