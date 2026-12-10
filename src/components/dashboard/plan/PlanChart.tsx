import { useState } from 'react'
import { PaceLegend, type LegendItem } from '~/components/charts/PaceLegend'
import { PaceLine } from '~/components/charts/PaceLine'
import { PaceTable, type PaceColumn } from '~/components/charts/PaceTable'
import type { ChartStep, Comparison, PlotLine, Target } from '~/components/charts/pace-line'
import { Icon } from '~/components/ui/Icon'
import type { Granularity } from '~/lib/spending/periods'
import * as messages from '~/paraglide/messages.js'

type PlanChartProps = {
  compact: boolean
  buckets: ChartStep[]
  granularity: Granularity
  line: PlotLine
  comparison?: Comparison | null
  target?: Target | null
  labelSpacing?: number
  /** The chart's accessible name, and the table's caption. */
  label: string
  /** Shown once there are two lines to tell apart; the dashes say which is which as well as the colour. */
  legend: LegendItem[]
  columns: PaceColumn[]
}

/** A budget's or goal's running total with its key, and the same numbers as a table a button away. */
export function PlanChart({ compact, buckets, granularity, line, comparison = null, target = null, labelSpacing, label, legend, columns }: PlanChartProps) {
  const [asTable, setAsTable] = useState(false)
  const rows = buckets
    .map((_, i) => i)
    .filter((i) => [line.values[i], line.projection?.values[i], comparison?.values[i]].some((value) => value !== null && value !== undefined))
  // Large screens: the chart takes the spare height up to 30rem; beyond that the room goes above it.
  const body = compact ? 'mt-1 h-44' : 'mt-1 max-h-[30rem] min-h-28 flex-1'

  return (
    <div className={compact ? 'mt-5' : 'mt-5 flex min-h-36 flex-1 flex-col justify-end lg:short:mt-3'}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        {legend.length > 1 && !asTable ? <PaceLegend items={legend} className="flex flex-wrap gap-y-1" /> : <span />}
        {/* An action, named for what it shows next, rather than a toggle whose label also flips. */}
        <button
          type="button"
          className="btn btn-ghost min-h-8 shrink-0 px-2 text-xs whitespace-nowrap max-lg:min-h-11"
          aria-label={asTable ? messages.plan_chart_view_chart_label() : messages.plan_chart_view_table_label()}
          onClick={() => setAsTable((wasTable) => !wasTable)}
        >
          <Icon name={asTable ? 'chart' : 'table'} className="size-4" />
          {asTable ? messages.plan_chart_view_chart() : messages.plan_chart_view_table()}
        </button>
      </div>
      {asTable ? (
        <PaceTable buckets={buckets} granularity={granularity} columns={columns} rows={rows} caption={label} className={body} />
      ) : (
        <div className={body}>
          <PaceLine
            buckets={buckets}
            granularity={granularity}
            lines={[line]}
            comparison={comparison}
            target={target}
            labelSpacing={labelSpacing}
            label={label}
          />
        </div>
      )}
    </div>
  )
}
