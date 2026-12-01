import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import type { SignOutReason } from './auth'
import { abortSessionRequests, ApiError, apiRequest, onSessionLost } from './api'

// apiRequest against a stubbed fetch, on paths the mock bank never answers.
const realFetch = globalThis.fetch
let lost: (SignOutReason | undefined)[] = []
/** The signal the last request went out with. */
let sentSignal: AbortSignal | null = null

function answer(status: number, body: unknown) {
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    sentSignal = init?.signal ?? null
    return Response.json(body, { status })
  }) as typeof fetch
}

/** A request that never answers, until its signal aborts. */
function hang() {
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
    sentSignal = init?.signal ?? null
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')), { once: true })
    })
  }) as typeof fetch
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (error) {
    assert.ok(error instanceof ApiError, `expected an ApiError, got ${String(error)}`)
    return error
  }
  assert.fail('expected the request to fail')
}

beforeEach(() => {
  lost = []
  sentSignal = null
  onSessionLost((reason) => lost.push(reason))
})
afterEach(() => {
  globalThis.fetch = realFetch
  onSessionLost(null)
})

describe('apiRequest and the session', () => {
  it('reports a 401 "unauthorized" as the session lost, with the server’s reason', async () => {
    answer(401, { error: { code: 'unauthorized', message: 'Signed out elsewhere.', reason: 'signed_out_elsewhere' } })
    const error = await failure(apiRequest('/api/backup'))
    assert.equal(error.code, 'unauthorized')
    assert.equal(error.reason, 'signed_out_elsewhere')
    assert.deepEqual(lost, ['signed_out_elsewhere'])
  })

  it('reports one without a reason too, and drops a reason it doesn’t know', async () => {
    answer(401, { error: { code: 'unauthorized', message: 'Gone.', reason: 'from_the_future' } })
    const error = await failure(apiRequest('/api/backup'))
    assert.equal(error.reason, undefined)
    assert.deepEqual(lost, [undefined])
  })

  it('never treats a wrong password, other errors or a lost connection as signed out', async () => {
    answer(401, { error: { code: 'invalid_credentials', message: 'That email and password don’t match.' } })
    assert.equal((await failure(apiRequest('/api/auth/login', { method: 'POST', body: '{}' }))).code, 'invalid_credentials')
    answer(403, { error: { code: 'unauthorized', message: 'Not this status.' } })
    await failure(apiRequest('/api/backup'))
    // The chat's flat error shape doesn't parse as an API error at all.
    answer(401, { error: 'unauthorized', message: 'Sign in to use ORORA’s AI.' })
    assert.equal((await failure(apiRequest('/api/backup'))).code, 'unknown_error')
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    assert.equal((await failure(apiRequest('/api/backup'))).code, 'network_error')
    assert.deepEqual(lost, [])
  })

  it('stops every request in flight when the session ends, then works again', async () => {
    hang()
    const pending = apiRequest('/api/backup')
    await Promise.resolve()
    abortSessionRequests()
    const error = await failure(pending)
    assert.equal(error.code, 'signed_out')
    answer(200, { ok: true })
    assert.deepEqual(await apiRequest('/api/auth/session'), { ok: true }, 'a fresh signal for what comes next')
    assert.equal(sentSignal?.aborted, false)
    assert.deepEqual(lost, [])
  })
})

describe('apiRequest and the caller’s own signal', () => {
  it('passes it on, and says "aborted" (not a network error) when the caller stops', async () => {
    hang()
    const stop = new AbortController()
    const pending = apiRequest('/api/backup', { method: 'PUT', body: '{}', signal: stop.signal })
    await Promise.resolve()
    assert.ok(sentSignal, 'fetch got a signal')
    assert.equal(sentSignal.aborted, false)
    stop.abort()
    assert.equal(sentSignal.aborted, true, 'the caller’s abort reaches fetch')
    const error = await failure(pending)
    assert.equal(error.code, 'aborted')
    assert.equal(error.message, 'Stopped.')
  })

  it('still stops for the session ending, which wins', async () => {
    hang()
    const stop = new AbortController()
    const pending = apiRequest('/api/backup', { method: 'PUT', body: '{}', signal: stop.signal })
    await Promise.resolve()
    abortSessionRequests()
    stop.abort()
    assert.equal((await failure(pending)).code, 'signed_out')
  })

  it('doesn’t send at all when already stopped', async () => {
    let sent = 0
    globalThis.fetch = (async () => {
      sent += 1
      return Response.json({})
    }) as typeof fetch
    const stop = new AbortController()
    stop.abort()
    assert.equal((await failure(apiRequest('/api/backup', { signal: stop.signal }))).code, 'aborted')
    assert.equal(sent, 0)
  })

  it('joins the two signals by hand where AbortSignal.any is missing', async () => {
    const any = AbortSignal.any
    try {
      ;(AbortSignal as { any?: unknown }).any = undefined
      hang()
      const stop = new AbortController()
      const pending = apiRequest('/api/backup', { signal: stop.signal })
      await Promise.resolve()
      stop.abort()
      assert.equal((await failure(pending)).code, 'aborted')
      hang()
      const second = apiRequest('/api/backup', { signal: new AbortController().signal })
      await Promise.resolve()
      abortSessionRequests()
      assert.equal((await failure(second)).code, 'signed_out')
    } finally {
      AbortSignal.any = any
    }
  })
})
