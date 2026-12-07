// In its own module, so hot-reloading the provider never re-creates the context object.
import { createContext } from 'react'
import { DEFAULT_FLAGS, type Flags } from '~/lib/flags'

/** Outside a provider, or before the server answers, every flag is at its default. */
export const FlagsContext = createContext<Flags>(DEFAULT_FLAGS)

/** Until the server answers, gated pages wait instead of saying "off". */
export const FlagsReadyContext = createContext(false)
