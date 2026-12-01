import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useElementSize } from '~/hooks/useElementSize'
import { formatDayYear, formatRange } from '~/lib/dates'
import { formatCount, formatMoneyCompact, formatMoneyWhole, formatMoneyWholeOrCents } from '~/lib/money'
import type { SeriesBucket } from '~/lib/spending/insights'
import type { LineKind, Slot } from '~/lib/spending/lines'
import type { Granularity } from '~/lib/spending/periods'
import { balanceScale, niceScale } from './scale'

const MARGIN = { top: 24, right: 6, bottom: 24, left: 50 }
/** Minimum gap between x-axis labels, by what they say ("12", "3 Nov", "Sept"). */
const LABEL_SPACING: Record<Granularity, number> = { day: 40, week: 60, month: 40 }
const UNIT: Record<Granularity, string> = { day: 'day', week: 'week', month: 'month' }

/** Series colours by slot: the indigo of old, then copper and plum (tokens in app.css). */
export const SLOT_COLORS: Record<Slot, string> = {
  0: 'var(--color-chart-line)',
  1: 'var(--color-chart-line-2)',
  2: 'var(--color-chart-line-3)',
}
const CONTEXT = 'var(--color-chart-context)'
/** The comparison is dashed as well as grey, so it reads beside any hue, in forced colours and in print. */
const COMPARISON_DASH = '4 4'
const PROJECTION_DASH = '6 4'

/** A step on the x-axis: only its dates and label matter here. */
export type ChartStep = Pick<SeriesBucket, 'key' | 'label' | 'from' | 'to'>

export function bucketLabel(bucket: Pick<SeriesBucket, 'from' | 'to'>, granularity: Granularity) {
  if (granularity === 'day') return formatDayYear(bucket.from)
  return formatRange({ from: bucket.from, to: bucket.to })
}

/**
 * The short line that keys a series in a legend or tooltip: a slot's colour, or
 * (tone "previous") the dashed grey of the comparison.
 */
export function LineKey({ tone = 'current', slot = 0, dashed = false }: { tone?: 'current' | 'previous'; slot?: Slot; dashed?: boolean }) {
  const context = tone === 'previous'
  return (
    <svg aria-hidden="true" width="14" height="2" viewBox="0 0 14 2" className={`shrink-0 ${context ? '' : `chart-slot-${slot}`}`}>
      <line
        x1={context || dashed ? 0 : 1}
        x2={context || dashed ? 14 : 13}
        y1="1"
        y2="1"
        stroke={context ? CONTEXT : SLOT_COLORS[slot]}
        strokeWidth="2"
        strokeLinecap={context || dashed ? 'butt' : 'round'}
        strokeDasharray={context || dashed ? '4 3' : undefined}
        opacity={dashed && !context ? 0.6 : undefined}
      />
    </svg>
  )
}

/** One line on the chart, step for step with `buckets`. */
export type PlotLine = {
  id: string
  /** In the tooltip and the screen-reader readout, e.g. "This month" or "Food". */
  name: string
  slot: Slot
  /** Where the line starts at the left edge (0 for running totals); null to start at its first value. */
  start: number | null
  /** At the end of each step; null where there's nothing to draw (steps to come, before tracking began). */
  values: (number | null)[]
  /** What each step added, for "R 120 that day · 3 purchases" when it's the only line. */
  steps?: number[] | null
  counts?: number[] | null
  /** What one transaction on the line is; without it the per-step note is left out. */
  noun?: 'purchase' | 'payment' | null
  /** Where something joined the line part-way (a goal set up mid-period): a hollow dot and a note. */
  joins?: { index: number; name: string }[]
  /**
   * Where the line is heading: values from its last actual point to the end of
   * the window (null before), drawn dashed at half strength in its colour.
   */
  projection?: { values: (number | null)[]; name?: string } | null
}

/** A grey dashed line to measure against, e.g. the period before or an even pace; drawn only beside a single running total. */
export type Comparison = { name: string; values: (number | null)[]; start?: number }

type PaceLineProps = {
  buckets: ChartStep[]
  granularity: Granularity
  /** Running totals share a zero-based axis; balances get one that may start above zero. */
  kind?: LineKind
  /** One to three lines. */
  lines: PlotLine[]
  comparison?: Comparison | null
  /** Accessible name, e.g. "Spending so far, 1 – 27 Nov 2026". */
  label: string
}

type Point = { x: number; y: number }
type Label = { key: string; x: number; y: number; text: string; anchor: 'start' | 'middle' | 'end'; tone: 'line' | 'context' }

const lastIndex = (values: (number | null)[]) => {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null && values[i] !== undefined) return i
  return -1
}

/**
 * How money added up over the period, or where a balance stood: up to three
 * lines in calm, distinct hues on one axis. A single running total keeps its
 * faint wash and the period before as a grey dashed line beside it. Recessive
 * grid, values at the line ends, and a crosshair readout on hover or arrow keys.
 */
export default function PaceLine({ buckets, granularity, kind = 'total', lines, comparison = null, label }: PaceLineProps) {
  // Fills the height its container gives it.
  const [ref, { width, height: measured }] = useElementSize<HTMLDivElement>()
  const height = Math.max(120, measured || 180)
  const [active, setActive] = useState<number | null>(null)
  const liveId = useId()
  const washId = `wash-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  const n = buckets.length
  const single = lines.length === 1 ? lines[0] : undefined
  const compare = kind === 'total' && single && comparison ? comparison : null
  const many = lines.length > 1

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right)
  const plotHeight = height - MARGIN.top - MARGIN.bottom
  const all = [
    ...lines.flatMap((l) => [l.start, ...l.values, ...(l.projection?.values ?? [])]),
    ...(compare ? [compare.start ?? 0, ...compare.values] : []),
  ].filter((v): v is number => v !== null && v !== undefined)
  const low = Math.min(...all, Infinity)
  const high = Math.max(...all, -Infinity)
  // A balance zooms in only once there are two points to show a change between; one point sits on a plain axis from zero.
  const zoom = kind === 'balance' && all.length >= 2
  const { bottom, top, ticks } = zoom ? balanceScale(low, high) : niceScale(Math.min(0, low), Math.max(1, high))
  const compactAxis = Math.max(Math.abs(top), Math.abs(bottom)) >= 1_000_000
  // The left edge is the start of the period; each step sits at its end.
  const x = (i: number) => MARGIN.left + ((i + 1) / Math.max(n, 1)) * plotWidth
  const y = (value: number) => MARGIN.top + plotHeight - ((value - bottom) / (top - bottom)) * plotHeight

  /** Each unbroken run of values, from the start value at the left edge when there is one. */
  const runs = (values: (number | null)[], start: number | null) => {
    const found: Point[][] = []
    let run: Point[] = start !== null && values[0] !== null && values[0] !== undefined ? [{ x: MARGIN.left, y: y(start) }] : []
    values.forEach((value, i) => {
      if (value === null || value === undefined) {
        if (run.length) found.push(run)
        run = []
      } else run.push({ x: x(i), y: y(value) })
    })
    if (run.length) found.push(run)
    return found
  }
  const pathOf = (points: Point[]) => points.map((p, k) => `${k ? 'L' : 'M'}${p.x} ${p.y}`).join('')

  const drawn = lines.map((line) => {
    const last = lastIndex(line.values)
    return {
      line,
      last,
      color: SLOT_COLORS[line.slot],
      path: runs(line.values, line.start).map(pathOf).join(''),
      projection: line.projection ? runs(line.projection.values, null).map(pathOf).join('') : '',
    }
  })
  const comparisonLast = compare ? lastIndex(compare.values) : -1
  const comparisonPath = compare && comparisonLast >= 0 ? runs(compare.values, compare.start ?? 0).map(pathOf).join('') : ''
  // The faint wash belongs to a lone running total that stays above zero.
  const washed = kind === 'total' && single && drawn[0]!.last >= 0 && [single.start, ...single.values].every((v) => v === null || v >= 0)

  // Values at the line ends, in text ink. Labels for the lines stack upwards out of
  // each other's way (or drop out if there's no room); the grey ones give way entirely.
  const box = (l: Label) => {
    const w = l.text.length * 7
    const left = l.anchor === 'end' ? l.x - w : l.anchor === 'middle' ? l.x - w / 2 : l.x
    return { left, right: left + w, top: l.y - 12, bottom: l.y + 2 }
  }
  type Box = ReturnType<typeof box>
  const clash = (a: Box, b: Box) => a.left < b.right + 6 && b.left < a.right + 6 && a.top < b.bottom + 2 && b.top < a.bottom + 2
  const endLabel = (key: string, i: number, value: number, tone: Label['tone']): Label => {
    const px = x(i)
    const anchor = px > width - 48 ? 'end' : px < MARGIN.left + 48 ? 'start' : 'middle'
    return { key, x: px, y: y(value) - 10, text: formatMoneyWhole(value), anchor, tone }
  }
  const live = drawn.filter((d) => d.last >= 0).map((d) => ({ ...d, value: d.line.values[d.last]! }))
  // The dot where each line stands now.
  const dots = live.map((d) => {
    const cx = x(d.last)
    const cy = y(d.value)
    return { id: d.line.id, box: { left: cx - 7, right: cx + 7, top: cy - 7, bottom: cy + 7 } }
  })
  const ends: Label[] = []
  const taken: Box[] = []
  // Lowest on screen first; each label moves up until it's clear of the ones already placed.
  for (const d of [...live].sort((a, b) => a.value - b.value)) {
    const labelled = endLabel(d.line.id, d.last, d.value, 'line')
    for (let blocker = taken.find((b) => clash(box(labelled), b)); blocker; blocker = taken.find((b) => clash(box(labelled), b))) {
      labelled.y = blocker.top - 4
    }
    const own = box(labelled)
    // No room above the plot, or it would sit on another line's dot: the value is still in the readout and the table.
    if (own.top < 0 || dots.some((dot) => dot.id !== d.line.id && clash(own, dot.box))) continue
    ends.push(labelled)
    taken.push(own)
  }
  const placed: Box[] = [...taken, ...dots.map((dot) => dot.box)]
  const secondary: Label[] = []
  if (single) {
    const proj = single.projection?.values ?? []
    const projLast = lastIndex(proj)
    if (projLast >= 0 && projLast > drawn[0]!.last) secondary.push(endLabel('projection', projLast, proj[projLast]!, 'context'))
  }
  if (compare && comparisonLast >= 0) secondary.push(endLabel('comparison', comparisonLast, compare.values[comparisonLast]!, 'context'))
  for (const l of secondary) {
    const own = box(l)
    if (own.top >= 0 && !placed.some((b) => clash(own, b))) {
      ends.push(l)
      placed.push(own)
    }
  }

  const slot = plotWidth / Math.max(n, 1)
  const labelEvery = Math.max(1, Math.ceil(LABEL_SPACING[granularity] / Math.max(slot, 1)))
  // Days read like a calendar (1, 8, 15, 22, 29); weeks and months as often as they fit, always the last.
  const showLabel = (i: number) =>
    granularity === 'day'
      ? i % 7 === 0 || (i === n - 1 && (n - 1) % 7 >= 3)
      : i === n - 1 || (i % labelEvery === 0 && n - 1 - i >= labelEvery)

  const at = (values: (number | null)[] | undefined, i: number) => values?.[i] ?? null
  const readable = buckets
    .map((_, i) =>
      lines.some((l) => at(l.values, i) !== null || at(l.projection?.values, i) !== null) || (compare && at(compare.values, i) !== null) ? i : -1,
    )
    .filter((i) => i >= 0)
  const activeBucket = active === null ? undefined : buckets[active]

  function pick(event: PointerEvent<SVGRectElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const i = Math.round(((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * n) - 1
    const clamped = Math.min(n - 1, Math.max(0, i))
    setActive(readable.includes(clamped) ? clamped : (readable.at(-1) ?? null))
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!readable.length) return
    const position = active === null ? -1 : readable.indexOf(active)
    const move: Record<string, number | undefined> = {
      ArrowRight: readable[Math.min(readable.length - 1, position + 1)],
      ArrowLeft: readable[Math.max(0, position - 1)],
      Home: readable[0],
      End: readable.at(-1),
    }
    if (event.key in move) {
      event.preventDefault()
      setActive(move[event.key] ?? null)
    } else if (event.key === 'Escape') {
      setActive(null)
    }
  }

  /** What one step reads as: one row per line, the projection where the line hasn't got there, the comparison. */
  const rowsAt = (i: number) => {
    const rows: { key: string; name: string; value: number; slot?: Slot; tone: 'line' | 'projection' | 'context' }[] = []
    for (const l of lines) {
      const value = at(l.values, i)
      const projected = at(l.projection?.values, i)
      if (value !== null) rows.push({ key: l.id, name: l.name, value, slot: l.slot, tone: 'line' })
      else if (projected !== null) rows.push({ key: `${l.id}-projection`, name: l.projection?.name ?? `${l.name}, at this pace`, value: projected, slot: l.slot, tone: 'projection' })
    }
    const before = compare ? at(compare.values, i) : null
    if (compare && before !== null) rows.push({ key: 'comparison', name: compare.name, value: before, tone: 'context' })
    return rows
  }

  /** The quiet line under the values: what the step added, how a balance has moved, a goal joining. */
  const noteAt = (i: number) => {
    const notes: string[] = []
    if (single && at(single.values, i) !== null) {
      if (kind === 'total' && single.noun && single.steps && single.counts) {
        const count = single.counts[i] ?? 0
        notes.push(
          `${formatMoneyWhole(single.steps[i] ?? 0)} that ${UNIT[granularity]} · ${formatCount(count)} ${count === 1 ? single.noun : `${single.noun}s`}`,
        )
      } else if (kind === 'balance') {
        // Against where it stood the day before the chart, or where tracking began.
        const firstIndex = single.values.findIndex((v) => v !== null && v !== undefined)
        const first = single.start ?? single.values[firstIndex] ?? null
        const change = (single.values[i] ?? 0) - (first ?? 0)
        if (first !== null && (single.start !== null || i > firstIndex)) {
          notes.push(change === 0 ? 'The same as at the start' : `${formatMoneyWholeOrCents(Math.abs(change))} ${change < 0 ? 'less' : 'more'} than at the start`)
        }
      }
    }
    for (const l of lines) for (const j of l.joins ?? []) if (j.index === i) notes.push(`Started tracking ${j.name}`)
    return notes
  }

  const describe = (i: number) =>
    [
      bucketLabel(buckets[i]!, granularity),
      ...rowsAt(i).map((r) =>
        kind === 'total' && r.tone !== 'projection'
          ? `${r.name}: ${formatMoneyWhole(r.value)} ${r.tone === 'context' ? 'by then' : 'so far'}`
          : `${r.name}: ${formatMoneyWhole(r.value)}`,
      ),
      ...noteAt(i).filter((note) => note.startsWith('Started')),
    ].join('. ')

  const activeX = active === null ? 0 : x(active)
  const tooltipOnLeft = activeX > MARGIN.left + plotWidth / 2
  const activeRows = active === null ? [] : rowsAt(active)
  const activeNotes = active === null ? [] : noteAt(active)

  return (
    <div
      ref={ref}
      // pan-y: a sideways finger scrubs the lines; an up-and-down one still scrolls the page.
      className="relative h-full min-h-28 touch-pan-y rounded-control focus-visible:outline-offset-4"
      tabIndex={0}
      role="group"
      aria-label={`${label}. Use the arrow keys to read each value.`}
      aria-describedby={liveId}
      data-lines={many ? 'many' : undefined}
      onKeyDown={onKeyDown}
      onBlur={() => setActive(null)}
    >
      <p id={liveId} className="sr-only" aria-live="polite">
        {active !== null ? describe(active) : ''}
      </p>

      <svg width={width} height={height} className="absolute inset-0 block overflow-visible" aria-hidden="true">
        {width > 0 && (
          <>
            <defs>
              <linearGradient id={washId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style={{ stopColor: single ? SLOT_COLORS[single.slot] : SLOT_COLORS[0], stopOpacity: 0.16 }} />
                <stop offset="100%" style={{ stopColor: single ? SLOT_COLORS[single.slot] : SLOT_COLORS[0], stopOpacity: 0 }} />
              </linearGradient>
            </defs>

            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  // Only a true zero gets the axis colour; a raised floor is just another grid line.
                  stroke={tick === 0 ? 'var(--color-chart-axis)' : 'var(--color-chart-grid)'}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text x={MARGIN.left - 10} y={y(tick)} dy="0.32em" textAnchor="end" className="num fill-foreground-muted text-[11px]">
                  {compactAxis ? formatMoneyCompact(tick) : formatMoneyWhole(tick)}
                </text>
              </g>
            ))}

            {buckets.map((bucket, i) =>
              showLabel(i) ? (
                <text
                  key={bucket.key}
                  x={x(i)}
                  y={height - 6}
                  // A label at the right edge ends there rather than hanging past the plot.
                  textAnchor={x(i) > width - MARGIN.right - 24 ? 'end' : 'middle'}
                  className="num fill-foreground-muted text-[11px]"
                >
                  {bucket.label}
                </text>
              ) : null,
            )}

            {washed && drawn[0]!.path && <path d={`${drawn[0]!.path}L${x(drawn[0]!.last)} ${y(0)}Z`} fill={`url(#${washId})`} />}
            {comparisonPath && (
              <path
                d={comparisonPath}
                fill="none"
                stroke={CONTEXT}
                strokeWidth={1.5}
                strokeDasharray={COMPARISON_DASH}
                strokeLinejoin="round"
                className="chart-context"
              />
            )}
            {drawn.map(
              (d) =>
                d.projection && (
                  <path
                    key={`${d.line.id}-projection`}
                    d={d.projection}
                    fill="none"
                    stroke={d.color}
                    strokeOpacity={0.5}
                    strokeWidth={2}
                    strokeDasharray={PROJECTION_DASH}
                    strokeLinejoin="round"
                  />
                ),
            )}
            {/* The first slot on top, so the line that was there first stays in front. */}
            {[...drawn].reverse().map(
              (d) =>
                d.path && (
                  <path
                    key={d.line.id}
                    d={d.path}
                    fill="none"
                    stroke={d.color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    className={`chart-slot-${d.line.slot}`}
                  />
                ),
            )}

            {/* Where a goal started being tracked part-way through. */}
            {drawn.flatMap((d) =>
              (d.line.joins ?? []).map((j) =>
                d.line.values[j.index] === null || d.line.values[j.index] === undefined ? null : (
                  <circle
                    key={`${d.line.id}-join-${j.index}-${j.name}`}
                    cx={x(j.index)}
                    cy={y(d.line.values[j.index]!)}
                    r={3}
                    fill="var(--color-page)"
                    stroke={d.color}
                    strokeWidth={1.5}
                  />
                ),
              ),
            )}

            {active !== null && (
              <line
                x1={activeX}
                x2={activeX}
                y1={MARGIN.top - 8}
                y2={y(bottom)}
                stroke="var(--color-chart-axis)"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
            )}

            {/* Where each line stands now, or the readout's points while reading. */}
            {(active === null
              ? drawn.filter((d) => d.last >= 0).map((d) => ({ key: d.line.id, at: d.last, value: d.line.values[d.last]!, color: d.color }))
              : [...activeRows]
                  .reverse()
                  .map((r) => ({ key: r.key, at: active, value: r.value, color: r.tone === 'context' ? CONTEXT : SLOT_COLORS[r.slot ?? 0] }))
            ).map((p) => (
              <circle key={p.key} cx={x(p.at)} cy={y(p.value)} r={4} fill={p.color} stroke="var(--color-page)" strokeWidth={2} />
            ))}

            {active === null &&
              ends.map((end) => (
                <text
                  key={end.key}
                  x={end.x}
                  y={end.y}
                  textAnchor={end.anchor}
                  className={`num text-xs ${end.tone === 'line' ? 'fill-ink font-medium' : 'fill-foreground-muted'}`}
                  paintOrder="stroke"
                  stroke="var(--color-page)"
                  strokeWidth={4}
                  strokeLinejoin="round"
                >
                  {end.text}
                </text>
              ))}

            {/* Hit target: the whole plot, snapping to the nearest step. */}
            <rect
              x={MARGIN.left}
              y={0}
              width={plotWidth}
              height={height}
              fill="transparent"
              onPointerMove={pick}
              onPointerDown={pick}
              onPointerLeave={() => setActive(null)}
            />
          </>
        )}
      </svg>

      {activeBucket && activeRows.length > 0 && (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-64 rounded-control border border-border-light bg-card px-3 py-2 shadow-[var(--shadow-pop)]"
          style={{
            top: MARGIN.top - 12,
            left: tooltipOnLeft ? undefined : activeX + 12,
            right: tooltipOnLeft ? width - activeX + 12 : undefined,
          }}
        >
          <p className="text-xs text-foreground-secondary">{bucketLabel(activeBucket, granularity)}</p>
          <dl className="mt-1 grid grid-cols-[auto_auto_auto] items-center gap-x-2 gap-y-0.5 text-sm">
            {activeRows.map((r) => (
              <div key={r.key} className="contents">
                {r.tone === 'context' ? <LineKey tone="previous" /> : <LineKey slot={r.slot} dashed={r.tone === 'projection'} />}
                <dt className="text-foreground-secondary">{r.name}</dt>
                <dd className={`num text-right ${r.tone === 'line' ? 'text-ink' : 'text-foreground'}`}>{formatMoneyWhole(r.value)}</dd>
              </div>
            ))}
          </dl>
          {activeNotes.map((note) => (
            <p key={note} className="mt-1 text-xs text-foreground-muted">
              {note}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
