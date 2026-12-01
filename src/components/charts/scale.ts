// Value axes for the charts, in cents. Pure, so the rules can be tested.

export type Scale = {
  /** The lowest tick: 0, a negative step for totals that dip below zero, or a raised floor for balances. */
  bottom: number
  top: number
  step: number
  ticks: number[]
}

/** The nearest clean step at or above `rough`: 1, 2, 2.5 or 5 × 10ⁿ, never finer than R 1. */
function niceStep(rough: number) {
  const value = Math.max(rough, 100)
  const magnitude = 10 ** Math.floor(Math.log10(value))
  return [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= value) ?? 10 * magnitude
}

function ticksBetween(bottom: number, top: number, step: number) {
  const count = Math.round((top - bottom) / step)
  return Array.from({ length: count + 1 }, (_, i) => bottom + i * step)
}

/**
 * A clean axis that always includes 0, in about three steps. Running totals
 * start at 0; one that dips below it ("left over" before payday) gets as many
 * negative steps as it needs, so the line never runs over the dates.
 */
export function niceScale(min: number, max: number): Scale {
  const low = Math.min(0, min)
  const high = Math.max(0, max)
  const step = niceStep(Math.max(high - low, 1) / 3)
  const bottom = low < 0 ? Math.floor(low / step) * step : 0
  const top = Math.max(Math.ceil(high / step) * step, bottom + step)
  return { bottom, top, step, ticks: ticksBetween(bottom, top, step) }
}

/**
 * An axis for balances (what's owed, what's saved). Starting a R 85 000 debt at
 * zero would hide a month of paying it down in a sliver, so the floor may rise,
 * but only so far: the axis always spans at least a fifth of the top value, so
 * a 1% wiggle can never fill the chart, and a floor that would land between
 * zero and that span drops to zero instead. A raised floor is drawn as a grid
 * line with its value, never as the zero line.
 */
export function balanceScale(min: number, max: number): Scale {
  const low = Math.max(0, min)
  const high = Math.max(0, max)
  const span = Math.max(high - low, 0.2 * high)
  // A quarter of the span as air under the lowest point.
  const floor = high - span * 1.25
  if (floor < span) return niceScale(0, high)
  const step = niceStep((high - floor) / 3)
  const bottom = Math.floor(floor / step) * step
  if (bottom < span) return niceScale(0, high)
  const top = Math.max(Math.ceil(high / step) * step, bottom + step)
  return { bottom, top, step, ticks: ticksBetween(bottom, top, step) }
}
