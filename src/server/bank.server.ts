import '@tanstack/react-start/server-only'
import { store } from './auth-api.server'
import { currentSession, tokenHashOf } from './auth.server'
import { flagOn } from './flags.server'
import { clientIp, limiter, RULES } from './rate-limit.server'
import { endedMessage, endedReason } from './session-events.server'

// The live bank. With the live-bank flag on for an account, its browser sends the bank's routes here
// (/api/bank/transactions, /api/bank/connections/:id/approve, …) instead of answering them with the
// simulated bank, and each one is passed to the bank API at BANK_API_URL: an open-banking provider's, or
// a service in front of one. Nothing is stored or logged here; transactions pass through to the browser,
// which encrypts them like any others. See docs/adr/0006-simulated-or-live-bank.md.

/** Statements are uploaded through here too; the browser caps a file at 5 MB. */
const MAX_BODY_BYTES = 6 * 1024 * 1024
const TIMEOUT_MS = 20_000
/** What crosses to the bank API and back: never the session cookie, never its own cookies. */
const REQUEST_HEADERS = ['accept', 'content-type']
const RESPONSE_HEADERS = ['content-type', 'retry-after']
/** Path segments the bank's routes use: no dots, so nothing can climb out of BANK_API_URL. */
const BANK_PATH = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/

const bankApiUrl = () => process.env.BANK_API_URL?.trim() || null

/** For the health check: whether a live bank is set up (it's never needed for the app to work). */
export const liveBankStatus = () => (bankApiUrl() ? 'ready' : 'off')

function fail(status: number, code: string, message: string, extra: { reason?: string; retryAfter?: number } = {}) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (extra.retryAfter) headers.set('Retry-After', String(extra.retryAfter))
  return Response.json({ error: { code, message, ...(extra.reason && { reason: extra.reason }) } }, { status, headers })
}

export async function handleBank(request: Request, path: string): Promise<Response> {
  const wait = await limiter.take(`bank|${clientIp(request)}`, RULES.addressRequests)
  if (wait) return fail(429, 'rate_limited', 'Too many requests. Please try again shortly.', { retryAfter: wait })

  const active = await currentSession(await store(), request)
  if (!active) {
    const reason = endedReason(tokenHashOf(request))
    return fail(401, 'unauthorized', endedMessage(reason), { reason: reason ?? undefined })
  }
  const { user } = active
  if (user.demo) return fail(403, 'simulated_only', 'The demo account uses the simulated bank.')
  if (!(await flagOn('live-bank', user))) return fail(403, 'feature_off', 'Live bank connections aren’t switched on for this account.')
  const base = bankApiUrl()
  if (!base) return fail(503, 'bank_unavailable', 'Live bank connections aren’t set up on this server yet.')
  if (!BANK_PATH.test(path)) return fail(404, 'not_found', 'Not found.')

  let body: ArrayBuffer | undefined
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const declared = request.headers.get('content-length')
    if (declared !== null && !(Number(declared) <= MAX_BODY_BYTES)) return fail(413, 'too_large', 'That file is too large.')
    body = await request.arrayBuffer()
    if (body.byteLength > MAX_BODY_BYTES) return fail(413, 'too_large', 'That file is too large.')
  }

  const target = new URL(path + new URL(request.url).search, base.endsWith('/') ? base : `${base}/`)
  const headers = new Headers({ 'X-ORORA-Account': user.id })
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  const key = process.env.BANK_API_KEY?.trim()
  if (key) headers.set('Authorization', `Bearer ${key}`)

  let upstream: Response
  try {
    upstream = await fetch(target, { method: request.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch (error) {
    // The address only: the path and query can name an account's connections.
    console.error('[bank] the bank API didn’t answer:', target.origin, error instanceof Error ? error.name : error)
    return fail(502, 'bank_unreachable', 'We couldn’t reach your bank just now. Please try again.')
  }
  const out = new Headers({ 'Cache-Control': 'no-store' })
  for (const name of RESPONSE_HEADERS) {
    const value = upstream.headers.get(name)
    if (value) out.set(name, value)
  }
  return new Response(upstream.body, { status: upstream.status, headers: out })
}
