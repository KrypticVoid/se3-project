import { useId, useState, type KeyboardEvent } from 'react'
import { useElementSize } from '~/hooks/useElementSize'
import { formatDayYear, formatRange } from '~/lib/dates'
import { formatCount, formatMoney, formatMoneyCompact, formatMoneyWhole } from '~/lib/money'
import type { SeriesBucket } from '~/lib/spending/insights'
import type { Granularity } from '~/lib/spending/periods'

const MARGIN = { top: 14, right: 8, bottom: 28, left: 56 }
/** Minimum gap between x-axis labels, by what they say ("12", "3 Nov", "Sept"). */
const LABEL_SPACING: Record<Granularity, number> = { day: 30, week: 56, month: 36 }

/** A clean axis: 0 and up to four steps of 1, 2, 2.5 or 5 × 10ⁿ. */
function niceScale(max: number) {
  const rough = Math.max(max, 1) / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude) as number
  const top = Math.ceil(max / step) * step || step
  const ticks: number[] = []
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v)
  return { top, ticks }
}

/** Column with a 4px rounded data end and a square base on the axis. */
function columnPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h)
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`
}

export function bucketLabel(bucket: SeriesBucket, granularity: Granularity) {
  if (granularity === 'day') return formatDayYear(bucket.from)
  return formatRange({ from: bucket.from, to: bucket.to })
}

type SpendColumnsProps = {
  buckets: SeriesBucket[]
  average: number
  granularity: Granularity
  /** Accessible name, e.g. "Spending per day, 1 – 26 Nov 2026". */
  label: string
}

/**
 * Single-series column chart: spending per day, week or month. One hue, a
 * recessive grid, a dashed average line, and a tooltip on hover or arrow keys.
 */
export default function SpendColumns({ buckets, average, granularity, label }: SpendColumnsProps) {
  // Fills whatever height its card gives it, so the dashboard fits the viewport.
  const [ref, { width, height: measured }] = useElementSize<HTMLDivElement>()
  // Fit whatever the card allows (short windows included); fewer gridlines when it's tight.
  const HEIGHT = Math.max(96, measured || 220)
  const [active, setActive] = useState<number | null>(null)
  const liveId = useId()

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right)
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const scale = niceScale(Math.max(average, ...buckets.map((b) => b.spent)))
  const { top } = scale
  const ticks = HEIGHT < 150 ? scale.ticks.filter((_, i, all) => i === 0 || i === all.length - 1) : scale.ticks
  const compactAxis = top >= 1_000_000
  const slot = buckets.length ? plotWidth / buckets.length : 0
  const barWidth = Math.min(24, Math.max(2, slot * 0.62))
  const y = (value: number) => MARGIN.top + plotHeight - (value / top) * plotHeight
  const labelEvery = Math.max(1, Math.ceil(LABEL_SPACING[granularity] / Math.max(slot, 1)))
  const lastIndex = buckets.length - 1
  const elapsed = buckets.map((b, i) => (b.future ? -1 : i)).filter((i) => i >= 0)

  const activeBucket = active === null ? undefined : buckets[active]
  const describe = (b: SeriesBucket) =>
    `${bucketLabel(b, granularity)}: ${formatMoney(b.spent)}, ${formatCount(b.count)} ${b.count === 1 ? 'purchase' : 'purchases'}`

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!elapsed.length) return
    const position = active === null ? -1 : elapsed.indexOf(active)
    const move: Record<string, number | undefined> = {
      ArrowRight: elapsed[Math.min(elapsed.length - 1, position + 1)],
      ArrowLeft: elapsed[Math.max(0, position - 1)],
      Home: elapsed[0],
      End: elapsed.at(-1),
    }
    if (event.key in move) {
      event.preventDefault()
      setActive(move[event.key] ?? null)
    } else if (event.key === 'Escape') {
      setActive(null)
    }
  }

  const tooltipX = activeBucket && active !== null ? MARGIN.left + slot * active + slot / 2 : 0

  return (
    <div
      ref={ref}
      className="relative h-full min-h-24 rounded-control focus-visible:outline-offset-4"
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

      <svg width={width} height={HEIGHT} className="absolute inset-0 block overflow-visible" aria-hidden="true" onPointerLeave={() => setActive(null)}>
        {width > 0 && (
          <>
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
                <text
                  x={MARGIN.left - 10}
                  y={y(tick)}
                  dy="0.32em"
                  textAnchor="end"
                  className="num fill-foreground-muted text-[11px]"
                >
                  {compactAxis ? formatMoneyCompact(tick) : formatMoneyWhole(tick)}
                </text>
              </g>
            ))}

            {buckets.map((bucket, i) => {
              const x = MARGIN.left + slot * i + (slot - barWidth) / 2
              const h = MARGIN.top + plotHeight - y(bucket.spent)
              // The last bucket is always labelled; regular labels too close to it give way.
              const showLabel = i === lastIndex || (i % labelEvery === 0 && lastIndex - i >= labelEvery)
              return (
                <g key={bucket.key}>
                  {!bucket.future && h > 0 && (
                    <path
                      d={columnPath(x, y(bucket.spent), barWidth, h)}
                      fill={active === i ? 'var(--color-chart-bar-hover)' : 'var(--color-chart-bar)'}
                    />
                  )}
                  {showLabel && (
                    <text
                      x={MARGIN.left + slot * i + slot / 2}
                      y={HEIGHT - 8}
                      textAnchor="middle"
                      className="num fill-foreground-muted text-[11px]"
                    >
                      {bucket.label}
                    </text>
                  )}
                  {/* Hit target: the whole column slot, not just the painted bar. */}
                  {!bucket.future && (
                    <rect
                      x={MARGIN.left + slot * i}
                      y={MARGIN.top}
                      width={slot}
                      height={plotHeight}
                      fill="transparent"
                      onPointerEnter={() => setActive(i)}
                      onPointerDown={() => setActive(i)}
                    />
                  )}
                </g>
              )
            })}

            {average > 0 && (
              <g className="pointer-events-none">
                <line
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(average)}
                  y2={y(average)}
                  stroke="var(--color-foreground-muted)"
                  strokeWidth={1}
                  strokeDasharray="4 4"
                  shapeRendering="crispEdges"
                />
                <text
                  x={width - MARGIN.right}
                  y={y(average) - 6}
                  textAnchor="end"
                  className="fill-foreground-secondary text-[11px] font-semibold"
                  paintOrder="stroke"
                  stroke="var(--color-card)"
                  strokeWidth={4}
                >
                  Avg {compactAxis ? formatMoneyCompact(average) : formatMoneyWhole(average)}
                </text>
              </g>
            )}
          </>
        )}
      </svg>

      {activeBucket && (
        <div
          className="pointer-events-none absolute z-10 min-w-36 -translate-x-1/2 -translate-y-full rounded-control border border-border-light bg-card px-3 py-2 shadow-[var(--shadow-pop)]"
          style={{
            left: Math.min(Math.max(tooltipX, 76), Math.max(76, width - 76)),
            top: Math.max(y(activeBucket.spent) - 10, 64),
          }}
        >
          <p className="num text-base font-bold text-ink">{formatMoney(activeBucket.spent)}</p>
          <p className="text-xs text-foreground-secondary">{bucketLabel(activeBucket, granularity)}</p>
          <p className="text-xs text-foreground-muted">
            {formatCount(activeBucket.count)} {activeBucket.count === 1 ? 'purchase' : 'purchases'}
          </p>
        </div>
      )}
    </div>
  )
}
