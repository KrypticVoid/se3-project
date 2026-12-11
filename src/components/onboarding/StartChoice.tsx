import { Icon } from '~/components/ui/Icon'
import { Illustration, type IllustrationName } from '~/components/ui/Illustration'

/** One way to start; `quiet` for the choice that adds nothing yet, `submit` for one that sends its form. */
export function StartChoice({
  illustration,
  title,
  line,
  onClick,
  disabled,
  quiet = false,
  submit = false,
  busy = false,
}: {
  illustration: IllustrationName
  title: string
  line: string
  onClick: () => void
  disabled?: boolean
  quiet?: boolean
  submit?: boolean
  /** Sending: stays focusable (aria-disabled), where `disabled` would drop focus. */
  busy?: boolean
}) {
  return (
    <button
      type={submit ? 'submit' : 'button'}
      onClick={onClick}
      disabled={disabled}
      aria-disabled={busy || undefined}
      className={`group flex w-full items-center gap-3 rounded-card border p-2.5 pr-4 text-left transition-colors disabled:cursor-default disabled:opacity-60 sm:gap-4 ${
        quiet
          ? 'border-transparent hover:border-glass-line hover:bg-glass'
          : 'border-glass-line bg-glass backdrop-blur-md hover:bg-card'
      }`}
    >
      <Illustration name={illustration} className="w-16 shrink-0 sm:w-[4.5rem]" />
      <span className="min-w-0 flex-1">
        <span className="block text-md font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-sm text-foreground-secondary">{line}</span>
      </span>
      <Icon name="arrow-right" className="size-4 shrink-0 text-foreground-muted transition-transform group-hover:translate-x-0.5 group-disabled:translate-x-0" />
    </button>
  )
}
