import { lock } from '~/lib/keyring'
import { loadAccountData, type AccountData } from './account-data'
import type { AccountSource } from './read-tools'
import { openSession, SignedOutError, type OpenSession } from './session'

/** Answers within a minute share one load, so a run of questions costs the server one round of requests. */
export const FRESH_FOR_MS = 60_000

/** Opens the session on first use, and again after it fails, so signing in again needs no restart. */
export function cachedAccount(
  open: () => Promise<OpenSession> = () => openSession(),
  load: (session: OpenSession) => Promise<AccountData> = (session) => loadAccountData(session),
  now = () => Date.now(),
): AccountSource {
  let session: Promise<OpenSession> | null = null
  let latest: { at: number; data: Promise<AccountData> } | null = null
  return async () => {
    if (latest && now() - latest.at < FRESH_FOR_MS) return latest.data
    session ??= open().catch((error: unknown) => {
      session = null
      throw error
    })
    const data = session.then(load)
    latest = { at: now(), data }
    try {
      return await data
    } catch (error) {
      latest = null
      if (error instanceof SignedOutError) {
        // The key goes with the session.
        lock()
        session = null
      }
      throw error
    }
  }
}
