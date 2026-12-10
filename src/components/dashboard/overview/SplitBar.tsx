import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { formatMoneyWhole } from '~/lib/money'
import type { Period } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import type { Part } from './fold-parts'

/** One bar split into its parts, biggest and deepest-tinted first, over a ranked two-column list. */
export function SplitBar({ parts, label, period, wideDetail }: { parts: Part[]; label: string; period: Period | undefined; wideDetail?: boolean }) {
  const [active, setActive] = useState<string | null>(null)
  const max = Math.max(1, ...parts.filter((part) => !part.rest).map((part) => part.amount))
  const color = (part: Part) =>
    part.rest
      ? 'var(--color-chart-context)'
      : `color-mix(in oklab, var(--color-chart-line) ${Math.round(38 + 62 * (part.amount / max))}%, var(--color-page))`
  const dim = (part: Part) => active !== null && active !== part.key

  return (
    // A container, so the list can drop the share column when its own columns get narrow.
    <div className="@container" onPointerLeave={() => setActive(null)}>
      <div role="img" aria-label={`${label}: ${parts.map((part) => `${part.name} ${part.detail}`).join(', ')}`} className="flex h-3 w-full gap-0.5">
        {parts.map((part) => (
          <span
            key={part.key}
            className={`h-full min-w-[3px] rounded-full transition-opacity duration-150 ${dim(part) ? 'opacity-35' : ''}`}
            style={{ flex: `${part.amount} 1 0%`, background: color(part) }}
            onPointerEnter={() => setActive(part.key)}
          />
        ))}
      </div>

      <ul
        className="mt-4 flex flex-col sm:grid sm:grid-flow-col sm:grid-cols-2 sm:gap-x-8 lg:short:mt-3"
        style={{ gridTemplateRows: `repeat(${Math.ceil(parts.length / 2)}, auto)` }}
      >
        {parts.map((part) => {
          const body = (
            <>
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: color(part) }} />
              <span className="min-w-0 flex-1 truncate text-md text-foreground @max-[26rem]:text-sm">{part.name}</span>
              <span className="num shrink-0 text-sm text-ink">{formatMoneyWhole(part.amount)}</span>
              {/* Narrow columns keep the names whole; the share is still in the bar and the row's tooltip. */}
              <span
                className={`hidden shrink-0 text-right text-xs text-foreground-muted max-sm:block @min-[31rem]:block ${wideDetail ? 'w-16' : 'num w-9'}`}
              >
                {part.detail}
              </span>
            </>
          )
          // tap-row: a full 44px tall target on touch screens.
          const itemClass = `tap-row -mx-2 flex h-9 min-w-0 items-center gap-2.5 rounded-control px-2 transition-opacity duration-150 lg:short:h-8 @max-[26rem]:gap-2 ${dim(part) ? 'opacity-50' : ''}`
          const handlers = {
            onPointerEnter: () => setActive(part.key),
            onFocus: () => setActive(part.key),
            onBlur: () => setActive(null),
          }
          return (
            <li key={part.key} className="min-w-0">
              {part.category ? (
                <Link
                  to="/dashboard/transactions"
                  search={{ period, category: part.category }}
                  className={`${itemClass} hover:bg-glass`}
                  title={messages.overview_split_bar_link_title({ name: part.name, amount: formatMoneyWhole(part.amount), detail: part.detail })}
                  {...handlers}
                >
                  {body}
                </Link>
              ) : (
                <div className={itemClass} title={`${part.name} · ${formatMoneyWhole(part.amount)} · ${part.detail}`} {...handlers}>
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
