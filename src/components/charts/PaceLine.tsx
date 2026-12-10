import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useElementSize } from '~/hooks/useElementSize'
import { formatCount, formatMoneyCompact, formatMoneyWhole, formatMoneyWholeOrCents } from '~/lib/money'
import type { LineKind, Slot } from '~/lib/spending/chart-lines'
import type { Granularity } from '~/lib/spending/periods'
import * as messages from '~/paraglide/messages.js'
import { ChartTooltip } from './ChartTooltip'
import { LineKey } from './LineKey'
import { bucketLabel, CONTEXT_COLOR, SLOT_COLORS, type ChartStep, type Comparison, type PlotLine, type Target } from './pace-line'
import { balanceScale, niceScale } from './scale'

const MARGIN = { top: 24, right: 6, bottom: 24, left: 50 }
// The least gap between x-axis labels, by what they say ("12", "3 Nov", "Sept").
const LABEL_SPACING: Record<Granularity, number> = { day: 40, week: 60, month: 40 }
const STEP_TOTAL: Record<Granularity, (inputs: { amount: string }) => string> = {
  day: messages.chart_step_total_day,
  week: messages.chart_step_total_week,
  month: messages.chart_step_total_month,
}
const STEP_COUNT: Record<NonNullable<PlotLine['noun']>, (inputs: { count: number; shown: string }) => string> = {
  purchase: messages.chart_step_purchases,
  payment: messages.chart_step_payments,
  deposit: messages.chart_step_deposits,
}

// The comparison is dotted as well as grey, and a projection long-dashed, so neither leans on colour alone.
const COMPARISON_DASH = '0.5 3.5'
const PROJECTION_DASH = '6 4'

type PaceLineProps = {
  buckets: ChartStep[]
  granularity: Granularity
  /** Running totals share a zero-based axis; balances get one that may start above zero. */
  kind?: LineKind
  lines: PlotLine[]
  comparison?: Comparison | null
  target?: Target | null
  /** The least gap between x-axis labels, for labels longer than the usual ("Mar ’27"). */
  labelSpacing?: number
  /** Accessible name, e.g. "Spending so far, 1 – 27 Nov 2026". */
  label: string
}

type Point = { x: number; y: number }
type Label = { key: string; x: number; y: number; text: string; anchor: 'start' | 'middle' | 'end'; tone: 'line' | 'context' }

const lastIndex = (values: (number | null)[]) => {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null && values[i] !== undefined) return i
  return -1
}

/** Up to three running totals or balances on one axis, read with a crosshair on hover or arrow keys. */
export function PaceLine({ buckets, granularity, kind = 'total', lines, comparison = null, target = null, labelSpacing, label }: PaceLineProps) {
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
    ...(target ? [target.value] : []),
  ].filter((v): v is number => v !== null && v !== undefined)
  const low = Math.min(...all, Infinity)
  const high = Math.max(...all, -Infinity)
  // A balance zooms in only once there are two points to show a change between.
  const zoom = kind === 'balance' && all.length >= 2
  const { bottom, top, ticks } = zoom ? balanceScale(low, high) : niceScale(Math.min(0, low), Math.max(1, high))
  const compactAxis = Math.max(Math.abs(top), Math.abs(bottom)) >= 1_000_000
  // The left edge is the start of the period; each step sits at its end.
  const x = (i: number) => MARGIN.left + ((i + 1) / Math.max(n, 1)) * plotWidth
  const y = (value: number) => MARGIN.top + plotHeight - ((value - bottom) / (top - bottom)) * plotHeight

  // Each unbroken run of values, from the start value at the left edge when there is one.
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
    const found = runs(line.values, line.start)
    return {
      line,
      last,
      color: SLOT_COLORS[line.slot],
      path: found.map(pathOf).join(''),
      // Where the line begins, so the wash under it closes along the baseline.
      left: found[0]?.[0]?.x ?? MARGIN.left,
      projection: line.projection ? runs(line.projection.values, null).map(pathOf).join('') : '',
    }
  })
  const comparisonLast = compare ? lastIndex(compare.values) : -1
  const comparisonPath = compare && comparisonLast >= 0 ? runs(compare.values, compare.start ?? 0).map(pathOf).join('') : ''
  // The faint wash belongs to a lone running total that stays above zero.
  const [lone] = drawn
  const washed = kind === 'total' && single && lone && lone.last >= 0 && [single.start, ...single.values].every((v) => v === null || v >= 0)

  // End labels stack upwards out of each other's way, or drop out; the grey ones give way entirely.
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
  // Each line that has a value, with its latest one.
  const live = drawn.flatMap((d) => {
    const value = d.line.values[d.last]
    return value === null || value === undefined ? [] : [{ ...d, value }]
  })
  const dots = live.map((d) => {
    const cx = x(d.last)
    const cy = y(d.value)
    return { id: d.line.id, box: { left: cx - 7, right: cx + 7, top: cy - 7, bottom: cy + 7 } }
  })
  const ends: Label[] = []
  // The target's own label sits at the start of its line, and the others keep clear of it.
  const targetLabel: Label | null = target
    ? { key: 'target', x: MARGIN.left + 4, y: y(target.value) - 6, text: target.label, anchor: 'start', tone: 'context' }
    : null
  const taken: Box[] = targetLabel ? [box(targetLabel)] : []
  // Lowest first; each label moves up until it's clear of the ones already placed.
  for (const d of [...live].sort((a, b) => a.value - b.value)) {
    const labelled = endLabel(d.line.id, d.last, d.value, 'line')
    for (let blocker = taken.find((b) => clash(box(labelled), b)); blocker; blocker = taken.find((b) => clash(box(labelled), b))) {
      labelled.y = blocker.top - 4
    }
    const own = box(labelled)
    // No room, or it would sit on another line's dot: the readout and the table still have it.
    if (own.top < 0 || dots.some((dot) => dot.id !== d.line.id && clash(own, dot.box))) continue
    ends.push(labelled)
    taken.push(own)
  }
  const placed: Box[] = [...taken, ...dots.map((dot) => dot.box)]
  const secondary: Label[] = []
  if (single) {
    const proj = single.projection?.values ?? []
    const projLast = lastIndex(proj)
    const projected = proj[projLast]
    if (lone && projLast > lone.last && projected !== null && projected !== undefined) {
      secondary.push(endLabel('projection', projLast, projected, 'context'))
    }
  }
  const compared = compare?.values[comparisonLast]
  if (compared !== null && compared !== undefined) secondary.push(endLabel('comparison', comparisonLast, compared, 'context'))
  for (const l of secondary) {
    // One ending on the target says what its label already does.
    if (target && l.text === formatMoneyWhole(target.value)) continue
    const own = box(l)
    if (own.top >= 0 && !placed.some((b) => clash(own, b))) {
      ends.push(l)
      placed.push(own)
    }
  }

  const slot = plotWidth / Math.max(n, 1)
  const labelEvery = Math.max(1, Math.ceil((labelSpacing ?? LABEL_SPACING[granularity]) / Math.max(slot, 1)))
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

  // One row per line, the projection where the line hasn't got there yet, then the comparison.
  const rowsAt = (i: number) => {
    const rows: { key: string; name: string; value: number; slot?: Slot; tone: 'line' | 'projection' | 'context' }[] = []
    for (const l of lines) {
      const value = at(l.values, i)
      const projected = at(l.projection?.values, i)
      if (value !== null) rows.push({ key: l.id, name: l.name, value, slot: l.slot, tone: 'line' })
      else if (projected !== null) rows.push({ key: `${l.id}-projection`, name: l.projection?.name ?? messages.chart_projection_name({ name: l.name }), value: projected, slot: l.slot, tone: 'projection' })
    }
    const before = compare ? at(compare.values, i) : null
    if (compare && before !== null) rows.push({ key: 'comparison', name: compare.name, value: before, tone: 'context' })
    return rows
  }

  const joinsAt = (i: number) =>
    lines.flatMap((l) => (l.joins ?? []).filter((j) => j.index === i).map((j) => messages.chart_started_tracking({ name: j.name })))

  const noteAt = (i: number) => {
    const notes: string[] = []
    if (single && at(single.values, i) !== null) {
      if (kind === 'total' && single.noun && single.steps && single.counts) {
        const count = single.counts[i] ?? 0
        notes.push(
          `${STEP_TOTAL[granularity]({ amount: formatMoneyWhole(single.steps[i] ?? 0) })} · ${STEP_COUNT[single.noun]({ count, shown: formatCount(count) })}`,
        )
      } else if (kind === 'balance') {
        // Against where it stood the day before the chart, or where tracking began.
        const firstIndex = single.values.findIndex((v) => v !== null && v !== undefined)
        const first = single.start ?? single.values[firstIndex] ?? null
        const change = (single.values[i] ?? 0) - (first ?? 0)
        if (first !== null && (single.start !== null || i > firstIndex)) {
          const amount = formatMoneyWholeOrCents(Math.abs(change))
          notes.push(change === 0 ? messages.chart_balance_same() : change < 0 ? messages.chart_balance_less({ amount }) : messages.chart_balance_more({ amount }))
        }
      }
    }
    return [...notes, ...joinsAt(i)]
  }

  const describe = (i: number) =>
    [
      ...(buckets[i] ? [bucketLabel(buckets[i], granularity)] : []),
      ...rowsAt(i).map((r) => {
        const inputs = { name: r.name, amount: formatMoneyWhole(r.value) }
        if (kind !== 'total' || r.tone === 'projection') return messages.chart_readout_value(inputs)
        return r.tone === 'context' ? messages.chart_readout_by_then(inputs) : messages.chart_readout_so_far(inputs)
      }),
      ...joinsAt(i),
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
      aria-label={messages.chart_pace_line_label({ label })}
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

            {washed && lone?.path && <path d={`${lone.path}L${x(lone.last)} ${y(0)}L${lone.left} ${y(0)}Z`} fill={`url(#${washId})`} />}
            {target && (
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(target.value)}
                y2={y(target.value)}
                stroke={CONTEXT_COLOR}
                strokeWidth={1}
                shapeRendering="crispEdges"
                className="chart-context"
              />
            )}
            {comparisonPath && (
              <path
                d={comparisonPath}
                fill="none"
                stroke={CONTEXT_COLOR}
                strokeWidth={2}
                strokeDasharray={COMPARISON_DASH}
                strokeLinecap="round"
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

            {drawn.flatMap((d) =>
              (d.line.joins ?? []).map((j) => ({ j, at: d.line.values[j.index] })).map(({ j, at }) =>
                at === null || at === undefined ? null : (
                  <circle
                    key={`${d.line.id}-join-${j.index}-${j.name}`}
                    cx={x(j.index)}
                    cy={y(at)}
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

            {(active === null
              ? live.map((d) => ({ key: d.line.id, at: d.last, value: d.value, color: d.color }))
              : [...activeRows]
                  .reverse()
                  .map((r) => ({ key: r.key, at: active, value: r.value, color: r.tone === 'context' ? CONTEXT_COLOR : SLOT_COLORS[r.slot ?? 0] }))
            ).map((p) => (
              <circle key={p.key} cx={x(p.at)} cy={y(p.value)} r={4} fill={p.color} stroke="var(--color-page)" strokeWidth={2} />
            ))}

            {targetLabel && (
              <text
                x={targetLabel.x}
                y={targetLabel.y}
                className="num fill-foreground-secondary text-xs"
                paintOrder="stroke"
                stroke="var(--color-page)"
                strokeWidth={4}
                strokeLinejoin="round"
              >
                {targetLabel.text}
              </text>
            )}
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

            {/* The whole plot is the hit target, snapping to the nearest step. */}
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
        <ChartTooltip
          title={bucketLabel(activeBucket, granularity)}
          style={{
            top: MARGIN.top - 12,
            left: tooltipOnLeft ? undefined : activeX + 12,
            right: tooltipOnLeft ? width - activeX + 12 : undefined,
          }}
        >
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
        </ChartTooltip>
      )}
    </div>
  )
}
