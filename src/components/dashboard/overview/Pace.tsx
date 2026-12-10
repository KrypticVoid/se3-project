import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { useState } from 'react'
import { LineKey } from '~/components/charts/LineKey'
import type { PlotLine } from '~/components/charts/pace-line'
import { PaceLegend, type LegendItem } from '~/components/charts/PaceLegend'
import { PaceLine } from '~/components/charts/PaceLine'
import { PaceTable, type PaceColumn } from '~/components/charts/PaceTable'
import { Icon } from '~/components/ui/Icon'
import { useChartLines } from '~/hooks/useChartLines'
import { formatDay } from '~/lib/dates'
import { formatMoney, formatMoneyWhole, formatSignedMoneyWhole } from '~/lib/money'
import { kindOf, lineMeta, listLabels, type LineId, type Slot } from '~/lib/spending/chart-lines'
import type { Period } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { balanceMove } from './balance-move'
import { LinePicker } from './LinePicker'
import { CHART_HEIGHT } from './pace-classes'
import type { PaneProps } from './pane-props'

const months = (count: number) => ({
  current: () => messages.overview_pace_these_months({ count }),
  previous: () => messages.overview_pace_months_before({ count }),
})

const LINE_NAMES: Record<Period, { current: () => string; previous: () => string }> = {
  'this-month': { current: messages.overview_pace_this_month, previous: messages.overview_pace_last_month },
  'last-month': { current: messages.overview_pace_last_month, previous: messages.overview_pace_month_before },
  '3m': months(3),
  '6m': months(6),
  '12m': months(12),
}

/** The table's per-step column for a lone running total; spending lines say Spent. */
const STEP_HEADINGS: Partial<Record<LineId, () => string>> = {
  in: messages.overview_pace_column_received,
  left: messages.overview_pace_column_net,
  'paid-debt': messages.overview_pace_column_paid,
  'saved-in': messages.overview_pace_column_saved,
}

/** A column heading with the line's key, so the table reads like the chart. */
const keyed = (slot: Slot | undefined, text: string) => (
  <span className="inline-flex items-center gap-1.5">
    <LineKey slot={slot} />
    {text}
  </span>
)

/** How the money added up (or where a balance stood); the heading itself picks the lines. */
export function Pace({ dashboard, className = '' }: PaneProps) {
  const [asTable, setAsTable] = useState(false)
  const { ids, slots, choose } = useChartLines(dashboard)
  const names = { current: LINE_NAMES[dashboard.period].current(), previous: LINE_NAMES[dashboard.period].previous() }
  const chosen = ids.flatMap((id) => dashboard.series.lines[id] ?? [])
  const kind = kindOf(ids[0] ?? 'spent')
  const single = chosen.length === 1 ? chosen[0] : undefined
  const previous = kind === 'total' && single?.previous?.some((value) => value !== null) ? single.previous : null
  const tracking = chosen.some((line) => line.values.some((value) => value !== null))
  const since = chosen.flatMap((line) => line.since ?? []).sort()[0]
  const allSpending = ids.length === 1 && ids[0] === 'spent'

  const range = dashboard.window.label
  const comparison = names.previous.toLowerCase()
  const label =
    kind === 'balance'
      ? messages.overview_pace_label_balance({ lines: listLabels(ids), range })
      : allSpending
        ? previous
          ? messages.overview_pace_label_spending_compared({ range, comparison })
          : messages.overview_pace_label_spending({ range })
        : previous
          ? messages.overview_pace_label_lines_compared({ lines: listLabels(ids), range, comparison })
          : messages.overview_pace_label_lines({ lines: listLabels(ids), range })

  const plotLines: PlotLine[] = chosen.map((line) => {
    const meta = lineMeta(line.id)
    return {
      id: line.id,
      // A lone running total is "This month" beside "Last month"; the heading already says what it is.
      name: single && kind === 'total' ? names.current : meta.label,
      slot: slots[line.id] ?? 0,
      start: line.start,
      values: line.values,
      steps: line.steps,
      counts: line.counts,
      noun: meta.noun ?? null,
      joins: line.joins,
    }
  })

  const move = single && kind === 'balance' ? balanceMove(single, dashboard) : null
  const legend: LegendItem[] = !tracking
    ? []
    : single
      ? kind === 'total'
        ? previous
          ? [
              { key: 'current', text: names.current, slot: slots[single.id] },
              { key: 'previous', text: names.previous, previous: true },
            ]
          : []
        : [{ key: single.id, text: move ? `${lineMeta(single.id).label} · ${move}` : lineMeta(single.id).label, slot: slots[single.id] }]
      : chosen.map((line) => ({ key: line.id, text: lineMeta(line.id).short, slot: slots[line.id] }))
  // Phones show the legend only with lines to tell apart, or a balance's change to tell.
  const phoneLegend = legend.length > 1 || Boolean(move)

  const rows = dashboard.series.buckets.map((_, i) => i).filter((i) => chosen.some((line) => line.values[i] !== null))
  const whole = (value: number | null | undefined) => (value === null || value === undefined ? '–' : formatMoneyWhole(value))
  const columns: PaceColumn[] =
    single && kind === 'total'
      ? [
          {
            key: 'step',
            header: STEP_HEADINGS[single.id]?.() ?? messages.overview_pace_column_spent(),
            cell: (i) => formatMoney(single.steps?.[i] ?? 0),
          },
          { key: 'so-far', header: messages.overview_pace_column_so_far(), cell: (i) => whole(single.values[i]), strong: true },
          ...(previous ? [{ key: 'previous', header: names.previous, cell: (i: number) => whole(previous[i]), edge: true }] : []),
        ]
      : single
        ? [
            { key: single.id, header: keyed(slots[single.id], lineMeta(single.id).label), cell: (i) => whole(single.values[i]), strong: true },
            {
              key: 'change',
              header: messages.overview_pace_column_change(),
              edge: true,
              cell: (i) => {
                const now = single.values[i]
                const before = i === 0 ? single.start : single.values[i - 1]
                if (now === null || now === undefined || before === null || before === undefined) return '–'
                const change = now - before
                // Signed the bank way, and never "−R 0" for a change that rounds to nothing.
                return formatSignedMoneyWhole(change)
              },
            },
          ]
        : chosen.map((line, index) => ({
            key: line.id,
            header: keyed(slots[line.id], lineMeta(line.id).short),
            cell: (i: number) => whole(line.values[i]),
            strong: index === 0,
            edge: index === chosen.length - 1,
          }))

  return (
    <section aria-labelledby="pace-title" className={`min-w-0 flex-col ${className}`}>
      {/* One line at every size: the chart's height is fixed, so a wrapped heading would push the page. */}
      <div className="flex min-h-8 shrink-0 items-center justify-between gap-x-4">
        <h2 id="pace-title" className="pane-title flex min-w-0 items-baseline gap-1 overflow-visible">
          {/* Real spaces between the words, so the heading's name reads as a sentence. */}
          <ParaglideMessage
            message={kind === 'total' ? messages.overview_pace_heading_total : messages.overview_pace_heading_balance}
            markup={{
              words: ({ children }) => <span className="shrink-0">{children}</span>,
              picker: () => <LinePicker dashboard={dashboard} value={ids} slots={slots} onChange={choose} />,
            }}
          />
        </h2>
        <div className="flex min-w-0 shrink-[3] items-center justify-end gap-3">
          {!asTable && legend.length > 0 && <PaceLegend items={legend} className="hidden sm:flex" />}
          <button
            type="button"
            className="btn btn-ghost min-h-8 shrink-0 px-2 text-xs whitespace-nowrap"
            aria-pressed={asTable}
            onClick={() => setAsTable((wasTable) => !wasTable)}
          >
            <Icon name={asTable ? 'chart' : 'table'} className="size-4" />
            {asTable ? messages.overview_pace_view_chart() : messages.overview_pace_view_table()}
          </button>
        </div>
      </div>

      {!tracking ? (
        // A goal set up after this period: say so, rather than drawing an empty frame.
        <div className={`mt-2 flex w-full items-center justify-center px-6 ${CHART_HEIGHT}`}>
          <p className="max-w-xs text-center text-sm leading-relaxed text-foreground-secondary">
            {since ? messages.overview_pace_untracked_since({ date: formatDay(since) }) : messages.overview_pace_untracked()}
          </p>
        </div>
      ) : asTable ? (
        <PaceTable
          buckets={dashboard.series.buckets}
          granularity={dashboard.series.granularity}
          columns={columns}
          rows={rows}
          caption={allSpending ? messages.overview_pace_label_spending({ range }) : label}
          className={`mt-2 ${CHART_HEIGHT}`}
        />
      ) : (
        <>
          <div className={`mt-2 w-full ${CHART_HEIGHT}`}>
            <PaceLine
              buckets={dashboard.series.buckets}
              granularity={dashboard.series.granularity}
              kind={kind}
              lines={plotLines}
              comparison={previous ? { name: names.previous, values: previous } : null}
              label={label}
            />
          </div>
          {phoneLegend && <PaceLegend items={legend} className="mt-2 flex overflow-hidden whitespace-nowrap sm:hidden" />}
        </>
      )}
    </section>
  )
}
