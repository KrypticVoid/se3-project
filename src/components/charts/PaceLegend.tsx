import type { Slot } from '~/lib/spending/chart-lines'
import * as messages from '~/paraglide/messages.js'
import { LineKey } from './LineKey'

/** `dashed`: a line's projection; `previous`: the grey dotted line it's measured against. */
export type LegendItem = { key: string; text: string; slot?: Slot; previous?: boolean; dashed?: boolean }

export function PaceLegend({ items, className = '' }: { items: LegendItem[]; className?: string }) {
  return (
    <ul
      className={`min-w-0 items-center gap-4 text-xs text-foreground-secondary ${className}`}
      aria-label={messages.chart_legend_label()}
      data-lines={items.length > 1 && !items.some((item) => item.previous) ? 'many' : undefined}
    >
      {items.map((item) => (
        <li key={item.key} className="flex min-w-0 items-center gap-1.5">
          {item.previous ? <LineKey tone="previous" /> : <LineKey slot={item.slot} dashed={item.dashed} />}
          <span className={`truncate ${items.length === 1 ? 'max-w-72' : 'max-w-36'}`}>{item.text}</span>
        </li>
      ))}
    </ul>
  )
}
