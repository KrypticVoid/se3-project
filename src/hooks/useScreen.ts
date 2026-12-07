import { useLocation } from '@tanstack/react-router'
import { useMemo } from 'react'
import { screenFrom } from '~/lib/ai/screen'
import { useSpending } from './useSpending'

/** The page Ask ORORA is open over, or null on the Ask page. */
export function useScreen() {
  const { pathname, search } = useLocation()
  const { period } = useSpending()
  return useMemo(() => screenFrom(pathname, search as Record<string, unknown>, period), [pathname, search, period])
}
