import type { Slot } from '~/lib/spending/chart-lines'
import { CONTEXT_COLOR, SLOT_COLORS } from './pace-line'

/** The short line that keys a series: a slot's colour (long dashes for its projection), or (`previous`) the comparison's grey dots. */
export function LineKey({ tone = 'current', slot = 0, dashed = false }: { tone?: 'current' | 'previous'; slot?: Slot; dashed?: boolean }) {
  const context = tone === 'previous'
  return (
    <svg aria-hidden="true" width="14" height="2" viewBox="0 0 14 2" className={`shrink-0 ${context ? '' : `chart-slot-${slot}`}`}>
      <line
        x1={dashed && !context ? 0 : 1}
        x2={dashed && !context ? 14 : 13}
        y1="1"
        y2="1"
        stroke={context ? CONTEXT_COLOR : SLOT_COLORS[slot]}
        strokeWidth="2"
        strokeLinecap={dashed && !context ? 'butt' : 'round'}
        strokeDasharray={context ? '0.5 3.5' : dashed ? '6 4' : undefined}
        opacity={dashed && !context ? 0.6 : undefined}
      />
    </svg>
  )
}
