import { useMediaQuery } from './useMediaQuery'

// The same edge as Tailwind's `max-lg:`, so a page's script and its classes agree on the layout.
const COMPACT_QUERY = '(max-width: 1023.98px)'

/** True on the bottom-bar layout (phones and small tablets); false on large screens and during SSR. */
export const useCompact = () => useMediaQuery(COMPACT_QUERY)
