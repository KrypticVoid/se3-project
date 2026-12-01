import type { ReactNode } from 'react'
import { bucketLabel } from '~/components/charts/pace-line'
import type { Dashboard } from '~/lib/spending/insights'
import type { Granularity } from '~/lib/spending/periods'
import { CHART_HEIGHT } from './pace-classes'

export type PaceColumn = { key: string; header: ReactNode; cell: (i: number) => string; strong?: boolean; edge?: boolean }

const STEP_NAMES: Record<Granularity, string> = { day: 'Day', week: 'Week', month: 'Month' }

/** The chart as a table: the full equivalent for anyone not reading the lines. */
export function PaceTable({ dashboard: d, columns, rows, caption }: { dashboard: Dashboard; columns: PaceColumn[]; rows: number[]; caption: string }) {
  return (
    <div data-fade="bottom" className={`scroll-area mt-2 ${CHART_HEIGHT}`}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-page text-left text-xs text-foreground-secondary">
          <tr className="border-b border-border-light">
            <th scope="col" className="py-2 pr-2 font-medium">
              {STEP_NAMES[d.series.granularity]}
            </th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`py-2 text-right font-medium ${c.edge ? '' : 'pr-2'}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-light">
          {rows.flatMap((i) => {
            const bucket = d.series.buckets[i]
            return bucket ? [{ i, bucket }] : []
          }).map(({ i, bucket }) => (
            <tr key={bucket.key}>
              <th scope="row" className="py-2 pr-2 text-left font-normal text-foreground">
                {bucketLabel(bucket, d.series.granularity)}
              </th>
              {columns.map((c) => (
                <td key={c.key} className={`num py-2 text-right ${c.edge ? '' : 'pr-2'} ${c.strong ? 'text-ink' : 'text-foreground-secondary'}`}>
                  {c.cell(i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
