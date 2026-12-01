import { useCallback, useSyncExternalStore } from 'react'

/** Whether a media query matches, kept live. False during SSR. */
export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (notify: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', notify)
      return () => media.removeEventListener('change', notify)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/**
 * Phones and small tablets: the app's bottom-bar layout, one story at a time.
 * The same edge as Tailwind's `max-lg:` (below 1024px), so a page's script and
 * its classes always agree on which layout is showing.
 */
export const COMPACT = '(max-width: 1023.98px)'

/** True on the compact (bottom-bar) layout; false on large screens and during SSR. */
export const useCompact = () => useMediaQuery(COMPACT)
