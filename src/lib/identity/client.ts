import { z } from 'zod'
import { apiRequest, ApiError } from '~/lib/api'
import { identityStatusSchema, type IdentityStatus, type IdentitySubmission } from './schema'

// Identity details go to the bank only (in the page for the simulated bank, passed straight through for a live one).

const responseSchema = z.object({ identity: identityStatusSchema })

/** The bank's view of who this is; null when the bank doesn't ask (a live bank without the check). */
export async function getIdentity(): Promise<IdentityStatus | null> {
  try {
    return responseSchema.parse(await apiRequest('/api/identity')).identity
  } catch (error) {
    if (error instanceof ApiError && error.code === 'not_found') return null
    throw error
  }
}

export async function submitIdentity(submission: IdentitySubmission): Promise<IdentityStatus> {
  const body = await apiRequest('/api/identity', { method: 'POST', body: JSON.stringify(submission) })
  return responseSchema.parse(body).identity
}
