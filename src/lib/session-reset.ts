import type { SignOutReason } from './auth'

// What a module holding something of the signed-in account's (a cache, a queue,
// an open database) does when the session ends. Each registers itself here, so
// signing out (src/lib/auth-client.ts endSession) can clear them all without
// importing them, and without import cycles. A module that never loaded holds
// nothing, so it has nothing to clear.

export type SignOutCleanup = (userId: string, reason: SignOutReason) => void | Promise<void>

const cleanups = new Set<SignOutCleanup>()

/** Run `cleanup` whenever a session ends. Returns the way to stop. */
export function registerSignOutCleanup(cleanup: SignOutCleanup): () => void {
  cleanups.add(cleanup)
  return () => {
    cleanups.delete(cleanup)
  }
}

/** Every registered cleanup, for this account; one failing doesn't stop the others. */
export async function runSignOutCleanup(userId: string, reason: SignOutReason): Promise<void> {
  const results = await Promise.allSettled([...cleanups].map(async (cleanup) => cleanup(userId, reason)))
  for (const result of results) {
    if (result.status === 'rejected') console.warn('[sign-out] a cleanup failed', result.reason)
  }
}
