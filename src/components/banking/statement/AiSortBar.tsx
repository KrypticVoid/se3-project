import { Icon } from '~/components/ui/Icon'
import type { AiSorting } from './ai-sorting'

const purchases = (n: number) => `${n} ${n === 1 ? 'purchase' : 'purchases'}`

/** The purchases ORORA hasn't seen before, and sorting them with AI; says what's sent before anything is. */
export function AiSortBar({
  ai,
  pending,
  always,
  onAlways,
  onSort,
}: {
  ai: AiSorting
  pending: number
  always: boolean
  onAlways: (always: boolean) => void
  onSort: () => void
}) {
  return (
    <div role="status" className="mt-3 rounded-control bg-accent-bg/60 px-3.5 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Icon name="sparkle" className={`size-4 shrink-0 text-accent-text ${ai.status === 'running' ? 'animate-pulse' : ''}`} />
        <p className="mr-auto min-w-0 flex-1 text-ink">
          {ai.status === 'running'
            ? `Sorting ${purchases(ai.asked)} with AI…`
            : ai.status === 'done'
              ? `AI sorted ${purchases(ai.sorted)}${ai.unsure ? ` and outlined ${ai.unsure} it wasn’t sure about` : ''}. Check ${ai.sorted === 1 ? 'it' : 'them'} before importing.`
              : ai.status === 'failed'
                ? ai.message
                : `${purchases(pending)} ${pending === 1 ? 'is' : 'are'} new to ORORA.`}
        </p>
        {(ai.status === 'idle' || ai.status === 'failed') && pending > 0 && (
          <button type="button" onClick={onSort} className="btn btn-secondary min-h-8 shrink-0 px-3 text-xs">
            {ai.status === 'failed' ? 'Try again' : 'Sort with AI'}
          </button>
        )}
      </div>
      {ai.status === 'idle' && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pl-7 text-xs text-foreground-secondary">
          <p>Only their names and amounts are sent, to Claude from Anthropic. You still review every row.</p>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={always}
              onChange={(e) => onAlways(e.target.checked)}
              className="size-3.5 accent-[var(--color-accent)]"
            />
            Do this for every statement
          </label>
        </div>
      )}
    </div>
  )
}
