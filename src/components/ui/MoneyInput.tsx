import {
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { MAX_AMOUNT_CENTS, parseMoneyInput, sanitizeMoneyEdit, tidyMoneyInput } from '~/lib/money'

/**
 * Why the text changed: 'edited' when the person typed, pasted, dropped or
 * deleted; 'tidied' when leaving the field only regrouped what was there
 * (1234,5 → 1 234,50, same amount). A form that clears a field's error as it's
 * fixed should do so on 'edited' only, so moving focus to another field after
 * a failed submit doesn't wipe this one's message.
 */
export type MoneyChange = 'edited' | 'tidied'

export type MoneyInputProps = {
  /** The text in the field, kept by the parent ("1 234,50"). */
  value: string
  /** Every change: the text to keep, its exact cents (null while it isn't an amount, or is over max), and why it changed. */
  onValueChange: (text: string, cents: number | null, how: MoneyChange) => void
  /** 'hero' is the one big amount of a flow; 'field' sits in a form with other fields. */
  size?: 'hero' | 'field'
  /** Largest amount in cents; more reports null cents. Defaults to R 100 000 000. */
  max?: number
  id?: string
  name?: string
  invalid?: boolean
  /** Ids of the text that describes the field (its hint or error). */
  describedBy?: string
  autoFocus?: boolean
  placeholder?: string
  /** Classes for the wrapper (width, margins). */
  className?: string
  /** Extra classes for the input itself, for a tighter field in a list. */
  inputClassName?: string
  inputRef?: Ref<HTMLInputElement>
  /** Enter pressed in the field (instead of submitting a surrounding form). */
  onEnter?: () => void
  /** Something typed or pasted was left out (a letter, a sign, a third decimal), so the field can say why. */
  onFiltered?: () => void
  /** data-* attributes pass through to the input (a flow's focus markers). */
  [data: `data-${string}`]: string | undefined
} & Pick<InputHTMLAttributes<HTMLInputElement>, 'aria-label' | 'aria-labelledby' | 'enterKeyHint' | 'onBlur'>

/**
 * Phones force every input to 16px (app.css, so iOS doesn't zoom on focus)
 * with an !important that only an inline !important outranks; the hero
 * amount is meant to be big, so it sets its size that way.
 */
const bigText = (input: HTMLInputElement) => input.style.setProperty('font-size', '2.25rem', 'important')

const SIZES = {
  hero: {
    prefix: 'left-4 font-display text-3xl',
    input: 'h-16 pl-11 font-display text-4xl font-normal',
  },
  field: {
    prefix: 'left-3.5 text-[0.9375rem]',
    input: 'pl-8',
  },
} as const

/**
 * An amount in rands. The field only ever holds digits, one decimal mark
 * (comma or point) and two decimals at most: letters, signs and a second mark
 * never appear, whether typed, pasted or dropped, and the caret stays where it
 * was. It groups thousands when it loses focus (1 234,50) and reports cents
 * read exactly from the text (see parseMoneyInput in lib/money).
 */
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

  /** Puts text in the field now (so nothing flashes) with the caret where it belongs. */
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

  // A formatted amount pasted over the whole field (R 1 234,56, 1,234.56) is
  // read as one amount, so its thousands marks aren't mistaken for decimals.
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
        R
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
          // What the field holds now (the last edit may not have rendered yet), grouped.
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

export default MoneyInput

/** Said when something typed was left out, so a key that did nothing isn't a mystery. */
export const MONEY_TYPING_NOTE = 'Numbers only, with up to two decimals for cents.'

type MoneyFieldProps = Omit<MoneyInputProps, 'id' | 'invalid' | 'describedBy' | 'onFiltered' | 'size'> & {
  id: string
  label: ReactNode
  /** What to fix, under the field; linked to it with aria-describedby. */
  error?: string
  /** A quiet line under the field (a suggestion, the rule); the error takes its place while there is one. */
  hint?: ReactNode
  /** Classes for the label, in place of the default (to match the form's other labels). */
  labelClassName?: string
}

/**
 * A labelled amount field for forms: MoneyInput with its label, its error or
 * hint under it (read out with the field), and a quiet note when a key was
 * left out ("Numbers only…") that goes as soon as the next one goes in.
 */
export function MoneyField({
  id,
  label,
  error,
  hint,
  className = '',
  labelClassName = 'text-sm font-medium text-ink',
  onValueChange,
  ...input
}: MoneyFieldProps) {
  const [filtered, setFiltered] = useState(false)
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const noteId = `${id}-note`
  const note = !error && filtered
  const describedBy = error ? errorId : note ? noteId : hint ? hintId : undefined
  return (
    <div className={className}>
      <label htmlFor={id} className={`block ${labelClassName}`}>
        {label}
      </label>
      <MoneyInput
        {...input}
        id={id}
        className="mt-1"
        invalid={Boolean(error)}
        describedBy={describedBy}
        onFiltered={() => setFiltered(true)}
        onValueChange={(text, cents, how) => {
          setFiltered(false)
          onValueChange(text, cents, how)
        }}
      />
      {/* Polite, so the note is read once without interrupting typing. */}
      <div aria-live="polite">
        {note && (
          <p id={noteId} className="mt-1 text-xs text-foreground-secondary">
            {MONEY_TYPING_NOTE}
          </p>
        )}
      </div>
      {error ? (
        <p id={errorId} className="mt-1 text-xs font-medium text-danger-text">
          {error}
        </p>
      ) : (
        hint &&
        !note && (
          <div id={hintId} className="mt-1 text-xs text-foreground-secondary">
            {hint}
          </div>
        )
      )}
    </div>
  )
}
