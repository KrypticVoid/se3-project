import type { SignOutReason } from './auth'

// Modules holding account data register here, so sign-out can clear them without import cycles.
export type SignOutCleanup = (userId: string, reason: SignOutReason) => void | Promise<void>

const cleanups = new Set<SignOutCleanup>()

export function registerSignOutCleanup(cleanup: SignOutCleanup): () => void {
  cleanups.add(cleanup)
  return () => {
    cleanups.delete(cleanup)
  }
}

export async function runSignOutCleanup(userId: string, reason: SignOutReason): Promise<void> {
  const results = await Promise.allSettled([...cleanups].map(async (cleanup) => cleanup(userId, reason)))
  for (const result of results) {
    if (result.status === 'rejected') console.warn('[sign-out] a cleanup failed', result.reason)
  }
}
