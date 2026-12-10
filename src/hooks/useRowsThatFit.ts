import { useLayoutEffect, useState } from 'react'
import { rowsThatFit } from '~/lib/row-fit'

// A phone row is h-16 (4rem), with a 1px hairline between rows.
const ROW_REM = 4
const ROW_DIVIDER = 1
const MIN_ROWS = 3

/** How many phone rows fit the list, measured before paint and kept live. */
export function useRowsThatFit(enabled: boolean) {
  const [node, setNode] = useState<HTMLElement | null>(null)
  const [room, setRoom] = useState({ height: 0, row: ROW_REM * 16 })
  useLayoutEffect(() => {
    if (!node || !enabled) return
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      const next = { height: Math.floor(node.getBoundingClientRect().height), row: ROW_REM * rem }
      setRoom((previous) => (previous.height === next.height && previous.row === next.row ? previous : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [node, enabled])
  const fit = rowsThatFit(room.height, room.row, MIN_ROWS, ROW_DIVIDER)
  return [setNode, fit] as const
}
