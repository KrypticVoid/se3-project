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
  return [1, 2, 2.5, 5, 10].map((multiplier) => multiplier * magnitude).find((step) => step >= value) ?? 10 * magnitude
}

function ticksBetween(bottom: number, top: number, step: number) {
  const count = Math.round((top - bottom) / step)
  return Array.from({ length: count + 1 }, (_, i) => bottom + i * step)
}

/** A clean cents axis that includes 0, in about three steps; a dip gets the negative steps it needs. */
export function niceScale(min: number, max: number): Scale {
  const low = Math.min(0, min)
  const high = Math.max(0, max)
  const step = niceStep(Math.max(high - low, 1) / 3)
  const bottom = low < 0 ? Math.floor(low / step) * step : 0
  const top = Math.max(Math.ceil(high / step) * step, bottom + step)
  return { bottom, top, step, ticks: ticksBetween(bottom, top, step) }
}

/** A balance axis whose floor may rise, but which spans at least a fifth of the top value. */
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
