import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { formatMoneyWhole } from '~/lib/money'
import type { Period } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import type { Part } from './fold-parts'

/** One bar split into its parts, biggest and deepest-tinted first, over a ranked two-column list. */
export function SplitBar({ parts, label, period, wideDetail }: { parts: Part[]; label: string; period: Period | undefined; wideDetail?: boolean }) {
  const [active, setActive] = useState<string | null>(null)
  const max = Math.max(1, ...parts.filter((p) => !p.rest).map((p) => p.amount))
  const color = (p: Part) =>
    p.rest
      ? 'var(--color-chart-context)'
      : `color-mix(in oklab, var(--color-chart-line) ${Math.round(38 + 62 * (p.amount / max))}%, var(--color-page))`
  const dim = (p: Part) => active !== null && active !== p.key

  return (
    // A container, so the list can drop the share column when its own columns get narrow.
    <div className="@container" onPointerLeave={() => setActive(null)}>
      <div role="img" aria-label={`${label}: ${parts.map((p) => `${p.name} ${p.detail}`).join(', ')}`} className="flex h-3 w-full gap-0.5">
        {parts.map((p) => (
          <span
            key={p.key}
            className={`h-full min-w-[3px] rounded-full transition-opacity duration-150 ${dim(p) ? 'opacity-35' : ''}`}
            style={{ flex: `${p.amount} 1 0%`, background: color(p) }}
            onPointerEnter={() => setActive(p.key)}
          />
        ))}
      </div>

      <ul
        className="mt-4 flex flex-col sm:grid sm:grid-flow-col sm:grid-cols-2 sm:gap-x-8 lg:short:mt-3"
        style={{ gridTemplateRows: `repeat(${Math.ceil(parts.length / 2)}, auto)` }}
      >
        {parts.map((p) => {
          const body = (
            <>
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: color(p) }} />
              <span className="min-w-0 flex-1 truncate text-md text-foreground @max-[26rem]:text-sm">{p.name}</span>
              <span className="num shrink-0 text-sm text-ink">{formatMoneyWhole(p.amount)}</span>
              {/* Narrow columns keep the names whole; the share is still in the bar and the row's tooltip. */}
              <span
                className={`hidden shrink-0 text-right text-xs text-foreground-muted max-sm:block @min-[31rem]:block ${wideDetail ? 'w-16' : 'num w-9'}`}
              >
                {p.detail}
              </span>
            </>
          )
          // tap-row: a full 44px tall target on touch screens.
          const itemClass = `tap-row -mx-2 flex h-9 min-w-0 items-center gap-2.5 rounded-control px-2 transition-opacity duration-150 lg:short:h-8 @max-[26rem]:gap-2 ${dim(p) ? 'opacity-50' : ''}`
          const handlers = {
            onPointerEnter: () => setActive(p.key),
            onFocus: () => setActive(p.key),
            onBlur: () => setActive(null),
          }
          return (
            <li key={p.key} className="min-w-0">
              {p.category ? (
                <Link
                  to="/dashboard/transactions"
                  search={{ period, category: p.category }}
                  className={`${itemClass} hover:bg-glass`}
                  title={messages.overview_split_bar_link_title({ name: p.name, amount: formatMoneyWhole(p.amount), detail: p.detail })}
                  {...handlers}
                >
                  {body}
                </Link>
              ) : (
                <div className={itemClass} title={`${p.name} · ${formatMoneyWhole(p.amount)} · ${p.detail}`} {...handlers}>
                  {body}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
