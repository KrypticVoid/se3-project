import { useNavigate, useSearch } from '@tanstack/react-router'
import { useMemo, useRef } from 'react'
import { usePreferences } from '~/hooks/usePreferences'
import { setPreferences } from '~/lib/preferences'
import { assignSlots, parseLines, type LineId, type Slot } from '~/lib/spending/chart-lines'
import type { Dashboard } from '~/lib/spending/insights'

/** A ?lines= link, else the device's last choice, kept to what this period can draw. */
export function useChartLines(dashboard: Dashboard) {
  const { chartLines } = usePreferences()
  const { lines: linked } = useSearch({ strict: false })
  const navigate = useNavigate()
  const drawable = (ids: LineId[]) => ids.filter((id) => dashboard.series.lines[id])
  const fromLink = linked === undefined ? [] : drawable(parseLines(linked, []))
  const remembered = drawable(chartLines)
  const ids: LineId[] = fromLink.length ? fromLink : remembered.length ? remembered : ['spent']
  const key = ids.join(',')
  // Each line keeps its colour while it stays on the chart.
  const slotsRef = useRef<Partial<Record<LineId, Slot>>>({})
  const slots = useMemo(() => (slotsRef.current = assignSlots(slotsRef.current, key.split(',') as LineId[])), [key])

  function choose(next: LineId[]) {
    setPreferences({ chartLines: next })
    // A link's choice gives way to the customer's own, which is remembered instead.
    if (linked !== undefined) {
      void navigate({ to: '.', search: (previous: Record<string, unknown>) => ({ ...previous, lines: undefined }), replace: true })
    }
  }
  return { ids, slots, choose }
}
