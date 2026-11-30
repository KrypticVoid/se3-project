// Only the context lives here, so hot-reloading the provider never swaps the
// context object out from under components that already use it.
import { createContext } from 'react'
import { DEFAULT_FLAGS, type Flags } from '~/lib/flags'

/** Outside a provider (or before the server answers), every flag is at its default. */
export const FlagsContext = createContext<Flags>(DEFAULT_FLAGS)
