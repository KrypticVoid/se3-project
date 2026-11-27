import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useElementSize } from '~/hooks/useElementSize'
import { formatDayYear, formatRange } from '~/lib/dates'
import { formatCount, formatMoneyCompact, formatMoneyWhole } from '~/lib/money'
import type { SeriesBucket } from '~/lib/spending/insights'
import type { Granularity } from '~/lib/spending/periods'

const MARGIN = { top: 24, right: 6, bottom: 24, left: 50 }
/** Minimum gap between x-axis labels, by what they say ("12", "3 Nov", "Sept"). */
const LABEL_SPACING: Record<Granularity, number> = { day: 40, week: 60, month: 40 }
const UNIT: Record<Granularity, string> = { day: 'day', week: 'week', month: 'month' }

export function bucketLabel(bucket: SeriesBucket, granularity: Granularity) {
  if (granularity === 'day') return formatDayYear(bucket.from)
  return formatRange({ from: bucket.from, to: bucket.to })
}

/** A clean axis: 0 and up to three steps of 1, 2, 2.5 or 5 × 10ⁿ. */
function niceScale(max: number) {
  const rough = Math.max(max, 1) / 3
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude
  const top = Math.ceil(max / step) * step || step
  const ticks: number[] = []
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v)
  return { top, ticks }
}

/** The short line that keys a series in a legend or tooltip. */
export function LineKey({ tone }: { tone: 'current' | 'previous' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-0.5 w-3.5 shrink-0 rounded-full ${tone === 'current' ? 'bg-chart-line' : 'bg-chart-context'}`}
    />
  )
}

type PaceLineProps = {
  buckets: SeriesBucket[]
  granularity: Granularity
  /** What each line is, e.g. "This month" and "Last month". */
  names: { current: string; previous: string }
  /** Accessible name, e.g. "Spending so far, 1 – 27 Nov 2026". */
  label: string
}

/**
 * How spending added up over the period: a running total in indigo over a
 * faint wash, and the period before in grey for comparison. Recessive grid,
 * values at the line ends, and a crosshair readout on hover or arrow keys.
 */
export default function PaceLine({ buckets, granularity, names, label }: PaceLineProps) {
  // Fills the height its container gives it.
  const [ref, { width, height: measured }] = useElementSize<HTMLDivElement>()
  const height = Math.max(120, measured || 180)
  const [active, setActive] = useState<number | null>(null)
  const liveId = useId()
  const washId = `wash-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  const n = buckets.length
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right)
  const plotHeight = height - MARGIN.top - MARGIN.bottom
  const { top, ticks } = niceScale(Math.max(1, ...buckets.map((b) => Math.max(b.total ?? 0, b.previous ?? 0))))
  const compactAxis = top >= 1_000_000
  // The left edge is the start of the period; each step sits at its end.
  const x = (i: number) => MARGIN.left + ((i + 1) / Math.max(n, 1)) * plotWidth
  const y = (value: number) => MARGIN.top + plotHeight - (value / top) * plotHeight

  const lastIndex = (pick: (b: SeriesBucket) => number | null) => {
    let last = -1
    for (let i = 0; i < n; i++) {
      if (pick(buckets[i]!) === null) break
      last = i
    }
    return last
  }
  const lastCurrent = lastIndex((b) => b.total)
  const lastPrevious = lastIndex((b) => b.previous)
  const linePath = (pick: (b: SeriesBucket) => number | null, last: number) => {
    let d = `M${MARGIN.left} ${y(0)}`
    for (let i = 0; i <= last; i++) d += `L${x(i)} ${y(pick(buckets[i]!) ?? 0)}`
    return d
  }
  const current = lastCurrent >= 0 ? linePath((b) => b.total, lastCurrent) : ''
  const previous = lastPrevious >= 0 ? linePath((b) => b.previous, lastPrevious) : ''

  // Values at the line ends. The grey one gives way when the two would overlap.
  const ends: { key: string; x: number; y: number; text: string; anchor: 'start' | 'middle' | 'end'; tone: 'current' | 'previous' }[] = []
  const endLabel = (i: number, value: number, tone: 'current' | 'previous') => {
    const text = formatMoneyWhole(value)
    const px = x(i)
    const anchor = px > width - 48 ? 'end' : px < MARGIN.left + 48 ? 'start' : 'middle'
    return { key: tone, x: px, y: y(value) - 10, text, anchor, tone } as const
  }
  if (lastCurrent >= 0) ends.push(endLabel(lastCurrent, buckets[lastCurrent]!.total!, 'current'))
  if (lastPrevious >= 0) {
    const grey = endLabel(lastPrevious, buckets[lastPrevious]!.previous!, 'previous')
    const box = (l: (typeof ends)[number]) => {
      const w = l.text.length * 7
      const left = l.anchor === 'end' ? l.x - w : l.anchor === 'middle' ? l.x - w / 2 : l.x
      return { left, right: left + w, top: l.y - 12, bottom: l.y + 2 }
    }
    const a = box(grey)
    // Keep clear of the other label and of the dot where the period stands now.
    const obstacles = ends.map(box)
    if (lastCurrent >= 0) {
      const cx = x(lastCurrent)
      const cy = y(buckets[lastCurrent]!.total!)
      obstacles.push({ left: cx - 7, right: cx + 7, top: cy - 7, bottom: cy + 7 })
    }
    const clashes = obstacles.some((b) => a.left < b.right + 6 && b.left < a.right + 6 && a.top < b.bottom + 2 && b.top < a.bottom + 2)
    if (!clashes) ends.push(grey)
  }

  const slot = plotWidth / Math.max(n, 1)
  const labelEvery = Math.max(1, Math.ceil(LABEL_SPACING[granularity] / Math.max(slot, 1)))
  // Days read like a calendar (1, 8, 15, 22, 29); weeks and months as often as they fit, always the last.
  const showLabel = (i: number) =>
    granularity === 'day'
      ? i % 7 === 0 || (i === n - 1 && (n - 1) % 7 >= 3)
      : i === n - 1 || (i % labelEvery === 0 && n - 1 - i >= labelEvery)
  const readable = buckets.map((b, i) => (b.total !== null || b.previous !== null ? i : -1)).filter((i) => i >= 0)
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

  const describe = (b: SeriesBucket) =>
    [
      bucketLabel(b, granularity),
      b.total !== null ? `${names.current}: ${formatMoneyWhole(b.total)} so far` : null,
      b.previous !== null ? `${names.previous}: ${formatMoneyWhole(b.previous)} by then` : null,
    ]
      .filter(Boolean)
      .join('. ')

  const activeX = active === null ? 0 : x(active)
  const tooltipOnLeft = activeX > MARGIN.left + plotWidth / 2

  return (
    <div
      ref={ref}
      className="relative h-full min-h-28 rounded-control focus-visible:outline-offset-4"
      tabIndex={0}
      role="group"
      aria-label={`${label}. Use the arrow keys to read each value.`}
      aria-describedby={liveId}
      onKeyDown={onKeyDown}
      onBlur={() => setActive(null)}
    >
      <p id={liveId} className="sr-only" aria-live="polite">
        {activeBucket ? describe(activeBucket) : ''}
      </p>

      <svg width={width} height={height} className="absolute inset-0 block overflow-visible" aria-hidden="true">
        {width > 0 && (
          <>
            <defs>
              <linearGradient id={washId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" style={{ stopColor: 'var(--color-chart-line)', stopOpacity: 0.16 }} />
                <stop offset="100%" style={{ stopColor: 'var(--color-chart-line)', stopOpacity: 0 }} />
              </linearGradient>
            </defs>

            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(tick)}
                  y2={y(tick)}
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

            {current && <path d={`${current}L${x(lastCurrent)} ${y(0)}Z`} fill={`url(#${washId})`} />}
            {previous && (
              <path d={previous} fill="none" stroke="var(--color-chart-context)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            )}
            {current && (
              <path d={current} fill="none" stroke="var(--color-chart-line)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            )}

            {active !== null && (
              <line
                x1={activeX}
                x2={activeX}
                y1={MARGIN.top - 8}
                y2={y(0)}
                stroke="var(--color-chart-axis)"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
            )}

            {/* Where the period stands now, or the readout's points while reading. */}
            {(active === null
              ? lastCurrent >= 0
                ? [{ value: buckets[lastCurrent]!.total!, at: lastCurrent, tone: 'current' as const }]
                : []
              : [
                  { value: activeBucket?.previous ?? null, at: active, tone: 'previous' as const },
                  { value: activeBucket?.total ?? null, at: active, tone: 'current' as const },
                ]
            )
              .filter((p): p is { value: number; at: number; tone: 'current' | 'previous' } => p.value !== null)
              .map((p) => (
                <circle
                  key={p.tone}
                  cx={x(p.at)}
                  cy={y(p.value)}
                  r={4}
                  fill={p.tone === 'current' ? 'var(--color-chart-line)' : 'var(--color-chart-context)'}
                  stroke="var(--color-page)"
                  strokeWidth={2}
                />
              ))}

            {active === null &&
              ends.map((end) => (
                <text
                  key={end.key}
                  x={end.x}
                  y={end.y}
                  textAnchor={end.anchor}
                  className={`num text-xs ${end.tone === 'current' ? 'fill-ink font-medium' : 'fill-foreground-muted'}`}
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

      {activeBucket && (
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
            {activeBucket.total !== null && (
              <>
                <LineKey tone="current" />
                <dt className="text-foreground-secondary">{names.current}</dt>
                <dd className="num text-right text-ink">{formatMoneyWhole(activeBucket.total)}</dd>
              </>
            )}
            {activeBucket.previous !== null && (
              <>
                <LineKey tone="previous" />
                <dt className="text-foreground-secondary">{names.previous}</dt>
                <dd className="num text-right text-foreground">{formatMoneyWhole(activeBucket.previous)}</dd>
              </>
            )}
          </dl>
          {activeBucket.total !== null && (
            <p className="mt-1 text-xs text-foreground-muted">
              {formatMoneyWhole(activeBucket.spent)} that {UNIT[granularity]} · {formatCount(activeBucket.count)}{' '}
              {activeBucket.count === 1 ? 'purchase' : 'purchases'}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
