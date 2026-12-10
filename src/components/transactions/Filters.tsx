import { useState, type ReactNode } from 'react'
import { Dialog } from '~/components/ui/Dialog'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { Icon } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'

/** The search box, with the filters beside it on large screens and behind one button on phones. */
export function Filters({
  query,
  onQuery,
  activeCount,
  onClear,
  controls,
}: {
  query: string
  onQuery: (value: string) => void
  activeCount: number
  onClear: () => void
  controls: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative shrink-0 border-b border-border-light px-5 py-3 sm:px-7 lg:px-9">
      <div className="flex flex-wrap items-center gap-2">
        {/* A set width (not "whatever's left"), so nothing after it moves when filters change. */}
        <label className="relative min-w-48 flex-1 lg:w-48 lg:flex-none xl:w-72">
          <span className="sr-only">{messages.transactions_search_label()}</span>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground-muted" />
          <input
            type="search"
            className="field-input min-h-10 py-2 pr-9 pl-9"
            placeholder={messages.transactions_search_placeholder()}
            title={messages.transactions_search_title()}
            // The address keeps 80 characters of it (validateSearch); a longer search would be dropped.
            maxLength={80}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
          {query && (
            <button
              type="button"
              onClick={() => onQuery('')}
              className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-foreground-muted hover:bg-surface hover:text-ink"
              aria-label={messages.transactions_search_clear()}
            >
              <Icon name="close" className="size-4" />
            </button>
          )}
        </label>
        <div className="hidden items-center gap-2 lg:flex">{controls}</div>
        <button
          type="button"
          onClick={() => setOpen((wasOpen) => !wasOpen)}
          aria-haspopup="dialog"
          // A set width, so the count appearing doesn't squeeze the search box.
          className="btn btn-secondary min-h-10 w-30 justify-center px-3 text-sm lg:hidden"
        >
          <Icon name="filter" className="size-4" />
          {messages.transactions_filters_button()}
          {activeCount > 0 && <span className="rounded-full bg-accent px-1.5 text-[11px] leading-4 text-on-accent">{activeCount}</span>}
        </button>
        {/* Always laid out on large screens but invisible until needed, so it never pushes anything. */}
        <button
          type="button"
          onClick={onClear}
          disabled={activeCount === 0}
          aria-hidden={activeCount === 0}
          tabIndex={activeCount === 0 ? -1 : undefined}
          className={`btn btn-ghost hidden min-h-10 px-3 text-sm lg:inline-flex ${activeCount === 0 ? 'lg:invisible' : ''}`}
        >
          {messages.transactions_filters_clear_button()}
        </button>
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title={messages.transactions_filters_dialog_title()}>
        <DialogBody>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{controls}</div>
        </DialogBody>
        <DialogFooter>
          {activeCount > 0 && (
            <button type="button" onClick={onClear} className="btn btn-ghost mr-auto px-3 text-sm">
              {messages.transactions_filters_clear_all_button()}
            </button>
          )}
          <button type="button" onClick={() => setOpen(false)} className="btn btn-primary px-5 text-sm">
            {messages.transactions_filters_show_results_button()}
          </button>
        </DialogFooter>
      </Dialog>
    </div>
  )
}
