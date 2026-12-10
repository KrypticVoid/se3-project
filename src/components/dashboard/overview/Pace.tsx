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
import { balanceMove } from './balance-move'
import { LinePicker } from './LinePicker'
import { CHART_HEIGHT } from './pace-classes'
import type { PaneProps } from './pane-props'

const LINE_NAMES: Record<Period, { current: string; previous: string }> = {
  'this-month': { current: 'This month', previous: 'Last month' },
  'last-month': { current: 'Last month', previous: 'Month before' },
  '3m': { current: 'These 3 months', previous: 'The 3 before' },
  '6m': { current: 'These 6 months', previous: 'The 6 before' },
  '12m': { current: 'These 12 months', previous: 'The 12 before' },
}

/** The table's per-step column for a lone running total; spending lines say Spent. */
const STEP_HEADINGS: Partial<Record<LineId, string>> = { in: 'Received', left: 'Net', 'paid-debt': 'Paid', 'saved-in': 'Saved' }

/** A column heading with the line's key, so the table reads like the chart. */
const keyed = (slot: Slot | undefined, text: string) => (
  <span className="inline-flex items-center gap-1.5">
    <LineKey slot={slot} />
    {text}
  </span>
)

/** How the money added up (or where a balance stood); the heading itself picks the lines. */
export function Pace({ dashboard: d, className = '' }: PaneProps) {
  const [asTable, setAsTable] = useState(false)
  const { ids, slots, choose } = useChartLines(d)
  const names = LINE_NAMES[d.period]
  const chosen = ids.flatMap((id) => d.series.lines[id] ?? [])
  const kind = kindOf(ids[0] ?? 'spent')
  const single = chosen.length === 1 ? chosen[0] : undefined
  const previous = kind === 'total' && single?.previous?.some((v) => v !== null) ? single.previous : null
  const tracking = chosen.some((line) => line.values.some((v) => v !== null))
  const since = chosen.flatMap((line) => line.since ?? []).sort()[0]
  const allSpending = ids.length === 1 && ids[0] === 'spent'

  const label =
    kind === 'balance'
      ? `${listLabels(ids)}, ${d.window.label}`
      : `${allSpending ? 'Spending' : listLabels(ids)} so far, ${d.window.label}${previous ? `, with ${names.previous.toLowerCase()} for comparison` : ''}`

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

  const move = single && kind === 'balance' ? balanceMove(single, d) : null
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

  const rows = d.series.buckets.map((_, i) => i).filter((i) => chosen.some((line) => line.values[i] !== null))
  const whole = (value: number | null | undefined) => (value === null || value === undefined ? '–' : formatMoneyWhole(value))
  const columns: PaceColumn[] =
    single && kind === 'total'
      ? [
          {
            key: 'step',
            header: STEP_HEADINGS[single.id] ?? 'Spent',
            cell: (i) => formatMoney(single.steps?.[i] ?? 0),
          },
          { key: 'so-far', header: 'So far', cell: (i) => whole(single.values[i]), strong: true },
          ...(previous ? [{ key: 'previous', header: names.previous, cell: (i: number) => whole(previous[i]), edge: true }] : []),
        ]
      : single
        ? [
            { key: single.id, header: keyed(slots[single.id], lineMeta(single.id).label), cell: (i) => whole(single.values[i]), strong: true },
            {
              key: 'change',
              header: 'Change',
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
        : chosen.map((line, k) => ({
            key: line.id,
            header: keyed(slots[line.id], lineMeta(line.id).short),
            cell: (i: number) => whole(line.values[i]),
            strong: k === 0,
            edge: k === chosen.length - 1,
          }))

  return (
    <section aria-labelledby="pace-title" className={`min-w-0 flex-col ${className}`}>
      {/* One line at every size: the chart's height is fixed, so a wrapped heading would push the page. */}
      <div className="flex min-h-8 shrink-0 items-center justify-between gap-x-4">
        <h2 id="pace-title" className="pane-title flex min-w-0 items-baseline gap-1 overflow-visible">
          {/* Real spaces between the words, so the heading's name reads as a sentence. */}
          <span className="shrink-0">{kind === 'total' ? 'How' : 'Where'}</span>{' '}
          <LinePicker dashboard={d} value={ids} slots={slots} onChange={choose} />{' '}
          <span className="shrink-0">{kind === 'total' ? 'added up' : 'stood'}</span>
        </h2>
        <div className="flex min-w-0 shrink-[3] items-center justify-end gap-3">
          {!asTable && legend.length > 0 && <PaceLegend items={legend} className="hidden sm:flex" />}
          <button
            type="button"
            className="btn btn-ghost min-h-8 shrink-0 px-2 text-xs whitespace-nowrap"
            aria-pressed={asTable}
            onClick={() => setAsTable((v) => !v)}
          >
            <Icon name={asTable ? 'chart' : 'table'} className="size-4" />
            {asTable ? 'Chart' : 'Table'}
          </button>
        </div>
      </div>

      {!tracking ? (
        // A goal set up after this period: say so, rather than drawing an empty frame.
        <div className={`mt-2 flex w-full items-center justify-center px-6 ${CHART_HEIGHT}`}>
          <p className="max-w-xs text-center text-sm leading-relaxed text-foreground-secondary">
            You started tracking this{since ? ` on ${formatDay(since)}` : ''}, after this period.
          </p>
        </div>
      ) : asTable ? (
        <PaceTable
          buckets={d.series.buckets}
          granularity={d.series.granularity}
          columns={columns}
          rows={rows}
          caption={allSpending ? `Spending so far, ${d.window.label}` : label}
          className={`mt-2 ${CHART_HEIGHT}`}
        />
      ) : (
        <>
          <div className={`mt-2 w-full ${CHART_HEIGHT}`}>
            <PaceLine
              buckets={d.series.buckets}
              granularity={d.series.granularity}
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
