import type { ReactNode } from 'react'
import { Icon } from '~/components/ui/Icon'
import Illustration, { type IllustrationName } from '~/components/ui/Illustration'

/**
 * The top of a welcome step: where the person is ("Step 1 of 2", in words),
 * the step's question as the page heading, and one sentence. The heading
 * takes focus when the step changes, so a screen reader starts there.
 */
export function StepHeading({
  line,
  title,
  illustration,
  children,
}: {
  line: string | null
  title: string
  illustration?: IllustrationName
  children: ReactNode
}) {
  return (
    <div>
      {illustration && <Illustration name={illustration} className="-ml-2 w-20 sm:w-24" />}
      {line && <p className={`text-sm text-foreground-muted ${illustration ? 'mt-1' : ''}`}>{line}</p>}
      <h1 data-welcome-heading tabIndex={-1} className="mt-1 font-display text-[1.75rem] leading-tight font-normal text-ink outline-none sm:text-[2rem]">
        {title}
      </h1>
      <p className="mt-2 text-[0.9375rem] leading-relaxed text-foreground-secondary">{children}</p>
    </div>
  )
}

/** One way to start: a drawn picture, a title and one line. `quiet` for the choice that adds nothing yet. */
export function Choice({
  illustration,
  title,
  line,
  onClick,
  disabled,
  quiet = false,
}: {
  illustration: IllustrationName
  title: string
  line: string
  onClick: () => void
  disabled?: boolean
  quiet?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`group flex w-full items-center gap-3 rounded-card border p-2.5 pr-4 text-left transition-colors disabled:cursor-default disabled:opacity-60 sm:gap-4 ${
        quiet
          ? 'border-transparent hover:border-glass-line hover:bg-glass'
          : 'border-glass-line bg-glass backdrop-blur-md hover:bg-card'
      }`}
    >
      <Illustration name={illustration} className="w-16 shrink-0 sm:w-[4.5rem]" />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-sm text-foreground-secondary">{line}</span>
      </span>
      <Icon name="arrow-right" className="size-4 shrink-0 text-foreground-muted transition-transform group-hover:translate-x-0.5 group-disabled:translate-x-0" />
    </button>
  )
}
