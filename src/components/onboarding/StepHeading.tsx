import type { ReactNode } from 'react'
import { Illustration, type IllustrationName } from '~/components/ui/Illustration'

/** Where the person is ("Step 1 of 2"), the step's question as the heading, and one sentence. */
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
      <p className="mt-2 text-md leading-relaxed text-foreground-secondary">{children}</p>
    </div>
  )
}
