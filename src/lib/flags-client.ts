import { apiRequest } from './api'
import { DEFAULT_FLAGS, FLAG_KEYS, flagsResponseSchema, type Flags } from './flags'
import { registerSignOutCleanup } from './session-reset'

// Asked once per account per page load, and again after signing in again. Shared by the React
// provider (src/components/app/FlagsProvider.tsx) and code outside React, such as where bank requests go.
const answers = new Map<string, Promise<Flags>>()
registerSignOutCleanup(() => answers.clear())

/** This account's flags; the defaults when they can't be loaded (and asked again next time). */
export function loadFlags(userId: string): Promise<Flags> {
  let pending = answers.get(userId)
  if (!pending) {
    pending = apiRequest('/api/flags')
      .then((body) => {
        const { flags } = flagsResponseSchema.parse(body)
        return Object.fromEntries(FLAG_KEYS.map((key) => [key, flags[key] ?? DEFAULT_FLAGS[key]])) as Flags
      })
      .catch((error: unknown) => {
        // Gated features stay hidden; ask again next time.
        console.warn('[flags] couldn’t load feature flags; using the defaults', error)
        answers.delete(userId)
        return DEFAULT_FLAGS
      })
    answers.set(userId, pending)
  }
  return pending
}
