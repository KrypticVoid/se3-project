import { Icon } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'

/** 1 … 4 5 6 … 12 */
export function Pager({ current, pages, onPage }: { current: number; pages: number; onPage: (page: number) => void }) {
  const shown = new Set([1, pages, current - 1, current, current + 1].filter((page) => page >= 1 && page <= pages))
  const list = [...shown].sort((a, b) => a - b)
  return (
    <nav aria-label={messages.transactions_pager_label()} className="flex items-center gap-1">
      <button type="button" onClick={() => onPage(current - 1)} disabled={current <= 1} className="btn btn-ghost size-9 min-h-9 p-0" aria-label={messages.transactions_pager_previous()}>
        <Icon name="chevron-left" className="size-4" />
      </button>
      <span className="num px-2 text-sm font-semibold text-foreground-secondary sm:hidden">
        {current} / {pages}
      </span>
      {list.map((page, i) => (
        <span key={page} className="hidden items-center sm:flex">
          {i > 0 && page - (list[i - 1] ?? page) > 1 && <span className="px-1 text-foreground-muted">…</span>}
          <button
            type="button"
            onClick={() => onPage(page)}
            aria-current={page === current ? 'page' : undefined}
            className="num inline-flex size-9 items-center justify-center rounded-control text-sm font-semibold text-foreground-secondary hover:bg-surface aria-[current=page]:bg-accent-bg aria-[current=page]:text-accent-text"
          >
            {page}
          </button>
        </span>
      ))}
      <button type="button" onClick={() => onPage(current + 1)} disabled={current >= pages} className="btn btn-ghost size-9 min-h-9 p-0" aria-label={messages.transactions_pager_next()}>
        <Icon name="chevron-right" className="size-4" />
      </button>
    </nav>
  )
}
