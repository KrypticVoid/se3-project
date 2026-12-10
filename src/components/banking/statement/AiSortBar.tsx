import { Icon } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'
import type { AiSorting } from './ai-sorting'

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
            ? messages.banking_statement_ai_running({ count: ai.asked })
            : ai.status === 'done'
              ? ai.unsure
                ? messages.banking_statement_ai_done_unsure({ count: ai.sorted, unsure: ai.unsure })
                : messages.banking_statement_ai_done({ count: ai.sorted })
              : ai.status === 'failed'
                ? ai.message
                : messages.banking_statement_ai_pending({ count: pending })}
        </p>
        {(ai.status === 'idle' || ai.status === 'failed') && pending > 0 && (
          <button type="button" onClick={onSort} className="btn btn-secondary min-h-8 shrink-0 px-3 text-xs">
            {ai.status === 'failed' ? messages.common_try_again() : messages.banking_statement_ai_sort_button()}
          </button>
        )}
      </div>
      {ai.status === 'idle' && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pl-7 text-xs text-foreground-secondary">
          <p>{messages.banking_statement_ai_privacy_note()}</p>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={always}
              onChange={(event) => onAlways(event.target.checked)}
              className="size-3.5 accent-[var(--color-accent)]"
            />
            {messages.banking_statement_ai_always_label()}
          </label>
        </div>
      )}
    </div>
  )
}
