import type { ReactNode } from 'react'
import type { Granularity } from '~/lib/spending/periods'
import * as messages from '~/paraglide/messages.js'
import { bucketLabel, type ChartStep } from './pace-line'

export type PaceColumn = { key: string; header: ReactNode; cell: (i: number) => string; strong?: boolean; edge?: boolean }

const STEP_NAMES: Record<Granularity, () => string> = {
  day: messages.chart_table_day_header,
  week: messages.chart_table_week_header,
  month: messages.chart_table_month_header,
}

/** The chart as a table: the full equivalent for anyone not reading the lines. `className` sets its height. */
export function PaceTable({
  buckets,
  granularity,
  columns,
  rows,
  caption,
  className = '',
}: {
  buckets: ChartStep[]
  granularity: Granularity
  columns: PaceColumn[]
  rows: number[]
  caption: string
  className?: string
}) {
  return (
    <div data-fade="bottom" className={`scroll-area ${className}`}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-page text-left text-xs text-foreground-secondary">
          <tr className="border-b border-border-light">
            <th scope="col" className="py-2 pr-2 font-medium">
              {STEP_NAMES[granularity]()}
            </th>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={`py-2 text-right font-medium ${column.edge ? '' : 'pr-2'}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-light">
          {rows.flatMap((i) => {
            const bucket = buckets[i]
            return bucket ? [{ i, bucket }] : []
          }).map(({ i, bucket }) => (
            <tr key={bucket.key}>
              <th scope="row" className="py-2 pr-2 text-left font-normal text-foreground">
                {bucketLabel(bucket, granularity)}
              </th>
              {columns.map((column) => (
                <td key={column.key} className={`num py-2 text-right ${column.edge ? '' : 'pr-2'} ${column.strong ? 'text-ink' : 'text-foreground-secondary'}`}>
                  {column.cell(i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
