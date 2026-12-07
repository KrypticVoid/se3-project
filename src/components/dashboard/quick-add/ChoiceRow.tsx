import type { ReactNode } from 'react'
import { Icon } from '~/components/ui/Icon'
import { CHOICE_ROW } from './step-classes'
import { focusHere } from './step-focus'

export function ChoiceRow({
  pressed,
  onClick,
  chip,
  title,
  detail,
  trailing,
  focus = false,
  disabled = false,
  roomy = false,
}: {
  pressed: boolean
  onClick: () => void
  chip: ReactNode
  title: string
  detail?: string | null
  /** Right-aligned, e.g. an amount. */
  trailing?: ReactNode
  focus?: boolean
  /** Shown, with its line saying why, but not a choice. */
  disabled?: boolean
  /** The first question's options: a little more room. */
  roomy?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={disabled ? undefined : pressed}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      {...focusHere(focus)}
      className={`${CHOICE_ROW} ${roomy ? 'min-h-[4.25rem] px-3.5 py-3' : 'min-h-14 px-3 py-2'}`}
    >
      {chip}
      <span className={`min-w-0 flex-1 ${disabled ? 'opacity-60' : ''}`}>
        {/* An amount sits on the name's line, so the line under it has the row's whole width. */}
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate text-md text-ink">{title}</span>
          {trailing && <span className="num shrink-0 text-md text-ink">{trailing}</span>}
        </span>
        {detail && <span className="block truncate text-sm text-foreground-muted">{detail}</span>}
      </span>
      {pressed && !disabled && !trailing && <Icon name="check" className="size-4 shrink-0 text-accent-text" />}
    </button>
  )
}
