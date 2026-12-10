import type { User } from '~/lib/auth'
import { identitySubmissionSchema, type IdentityStatus } from '~/lib/identity/schema'
import { delay, http, json } from './router'
import { mockDb } from './db'
import { apiError, LATENCY_MS, readJson, requestUser } from './http'
import { currentOroraLink } from './orora'

// The bank's know-your-customer check (FICA), simulated: Home Affairs, sanctions lists and the address all "pass".

const NONE: IdentityStatus = { status: 'none' }

/** The bank's check, or the one it must already have done: a bank linked before the check existed (the demo's ORORA Bank). */
function identityOf(user: User): IdentityStatus {
  const stored = mockDb.identity(user.id)
  if (stored) return stored
  const linked = currentOroraLink(user).linked || mockDb.connections(user.id).some((connection) => connection.status !== 'pending')
  return linked ? { status: 'verified' } : NONE
}

/** What linking a bank needs first; the bank, not ORORA, decides. */
export const identityVerified = (user: User) => identityOf(user).status === 'verified'

export const identityHandlers = [
  http.get('/api/identity', async ({ request }) => {
    await delay(LATENCY_MS / 2)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    return json({ identity: identityOf(user) })
  }),

  http.post('/api/identity', async ({ request }) => {
    // Long enough for the checks on screen to read as checks.
    await delay(LATENCY_MS * 8)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    const parsed = identitySubmissionSchema.safeParse(await readJson(request))
    if (!parsed.success) return apiError(400, 'validation_error', 'Some details are missing or don’t look right.')
    const { document, publicRole } = parsed.data
    // Kept: that the check passed, and how to refer to it. The details themselves go no further.
    const identity: IdentityStatus = {
      status: 'verified',
      reference: `FICA-${crypto.randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`,
      document: document.type,
      lastDigits: document.number.slice(-3),
      verifiedAt: new Date().toISOString(),
      extraReview: publicRole,
    }
    return json({ identity: mockDb.saveIdentity(user.id, identity) })
  }),
]
