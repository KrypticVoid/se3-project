import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import type { ActiveSession } from './auth.server'
import {
  announcementFrom,
  announceEnded,
  closeAllStreams,
  connectSessionBus,
  hearEnded,
  type EndedMessage,
  type SessionBus,
  endedReason,
  openSessionStream,
  resetSessionEventsForTests,
  watch,
  watcherCount,
} from './session-events.server'
import { readStream } from './session-stream.testing'
import { sqliteStore, type AccountStore, type UserRecord } from './store.server'

const DAY = 24 * 60 * 60_000

describe('session hub', () => {
  after(() => resetSessionEventsForTests())

  it('tells only the sessions it names, and remembers why for a day', () => {
    const heard: string[] = []
    const stopA = watch('hub-a', { userId: 'u', end: (reason) => heard.push(`a:${reason}`) })
    const stopB = watch('hub-b', { userId: 'u', end: (reason) => heard.push(`b:${reason}`) })
    assert.equal(watcherCount(), 2)

    announceEnded(['hub-a'], 'password_changed', 1_000)
    assert.deepEqual(heard, ['a:password_changed'])
    assert.equal(endedReason('hub-a', 2_000), 'password_changed')
    assert.equal(endedReason('hub-b', 2_000), null)
    assert.equal(endedReason(null), null)
    assert.equal(endedReason('hub-a', 1_000 + DAY), null, 'forgotten after a day')

    stopA()
    stopA()
    announceEnded(['hub-a'], 'signed_out_elsewhere')
    assert.deepEqual(heard, ['a:password_changed'], 'no one listens there any more')
    stopB()
    assert.equal(watcherCount(), 0)
  })

  it('closes the oldest stream when one session has too many', () => {
    const closed: number[] = []
    const stops = Array.from({ length: 9 }, (_, i) => watch('hub-many', { userId: 'u', end: () => closed.push(i) }))
    assert.deepEqual(closed, [0])
    assert.equal(watcherCount(), 8)
    for (const stop of stops) stop()
    assert.equal(watcherCount(), 0)
  })
})

describe('session hub across instances', () => {
  // Real token hashes are SHA-256 in hex; announcements between instances accept nothing else.
  const hash = (seed: number) => seed.toString(16).padStart(64, '0')
  after(() => resetSessionEventsForTests())

  it('tells this instance’s devices about another instance’s announcement, and remembers why', () => {
    const heard: string[] = []
    const stop = watch(hash(1), { userId: 'u', end: (reason) => heard.push(String(reason)) })
    hearEnded(announcementFrom('another', 'password_changed', [hash(1), hash(2)]), 5_000)
    assert.deepEqual(heard, ['password_changed'])
    assert.equal(endedReason(hash(2), 6_000), 'password_changed', 'a device that wasn’t connected hears on its next request')
    stop()
  })

  it('skips its own announcements when they come back, and ignores anything malformed', () => {
    const heard: string[] = []
    const stop = watch(hash(3), { userId: 'u', end: (reason) => heard.push(String(reason)) })
    hearEnded(announcementFrom('this', 'signed_out_elsewhere', [hash(3)]))
    hearEnded('not json')
    hearEnded(JSON.stringify({ origin: 'x', reason: 'made_up', tokenHashes: [hash(3)] }))
    hearEnded(JSON.stringify({ origin: 'x', reason: 'signed_out', tokenHashes: ['not-a-hash'] }))
    assert.deepEqual(heard, [])
    stop()
  })

  it('tells the other instances what it announces, once connected', async () => {
    const sent: EndedMessage[] = []
    let listening = false
    const bus: SessionBus = {
      async publish(message) {
        sent.push(message)
      },
      async subscribe() {
        listening = true
        return async () => {
          listening = false
        }
      },
    }
    announceEnded([hash(4)], 'signed_out')
    assert.equal(sent.length, 0, 'nothing to tell before joining')

    await connectSessionBus(bus)
    await connectSessionBus(bus)
    assert.equal(listening, true)
    announceEnded([hash(5), hash(6)], 'account_closed')
    announceEnded([], 'account_closed')
    assert.deepEqual(
      sent.map((message) => [message.reason, message.tokenHashes]),
      [['account_closed', [hash(5), hash(6)]]],
    )

    await resetSessionEventsForTests()
    assert.equal(listening, false)
  })
})

describe('session stream', () => {
  let accountStore: AccountStore
  const user: UserRecord = {
    id: 'usr_stream',
    email: 'stream@example.test',
    name: 'Stream Test',
    createdAt: 1,
    authHash: 'h',
    kdfSalt: 's',
    kdfIterations: 600_000,
    passwordKey: { iv: 'A'.repeat(16), ct: 'B'.repeat(64) },
    recoveryHash: 'r',
    recoveryKey: { iv: 'A'.repeat(16), ct: 'B'.repeat(64) },
    demo: false,
    recoverySavedAt: null,
    startedAt: null,
  }

  async function session(tokenHash: string): Promise<ActiveSession> {
    const record = { tokenHash, userId: user.id, deviceKey: 'd', createdAt: Date.now(), expiresAt: Date.now() + DAY }
    await accountStore.insertSession(record)
    return { user, session: record }
  }

  const request = (signal?: AbortSignal) => new Request('http://localhost/api/auth/events', { signal })

  before(async () => {
    accountStore = await sqliteStore(':memory:')
    await accountStore.insertUser(user)
  })
  after(async () => {
    // Every stream closed, so no timer or reader keeps the test process alive.
    await resetSessionEventsForTests()
    await accountStore.close()
  })

  it('says ready at once, pings, and ends with the announced reason', async () => {
    const response = openSessionStream(accountStore, await session('st-1'), request(), { heartbeatMs: 20 })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8')
    assert.match(response.headers.get('cache-control')!, /no-store/)
    assert.match(response.headers.get('cache-control')!, /no-transform/)
    assert.equal(response.headers.get('x-accel-buffering'), 'no')
    const stream = readStream(response)
    try {
      assert.deepEqual(await stream.next(), { event: 'ready', data: '{}' })
      assert.ok(await stream.sees(': ping'), 'a heartbeat')
      assert.equal(watcherCount(), 1)
      announceEnded(['st-1'], 'signed_out_elsewhere')
      assert.deepEqual(await stream.next(), { event: 'ended', data: '{"reason":"signed_out_elsewhere"}' })
      assert.ok(await stream.closes(), 'the server closes it')
      assert.equal(watcherCount(), 0)
    } finally {
      await stream.cancel()
    }
  })

  it('notices a session that ended without an announcement', async () => {
    const stream = readStream(openSessionStream(accountStore, await session('st-2'), request(), { recheckMs: 20 }))
    try {
      assert.equal((await stream.next()).event, 'ready')
      await accountStore.deleteSession('st-2')
      assert.deepEqual(await stream.next(), { event: 'ended', data: '{"reason":"expired"}' })
      assert.ok(await stream.closes())
    } finally {
      await stream.cancel()
    }
  })

  it('says a session that lapsed before the 12-hour limit was left idle', async () => {
    const stream = readStream(openSessionStream(accountStore, await session('st-idle'), request(), { recheckMs: 20 }))
    try {
      assert.equal((await stream.next()).event, 'ready')
      await accountStore.extendSession('st-idle', Date.now() - 1)
      assert.deepEqual(await stream.next(), { event: 'ended', data: '{"reason":"inactive"}' })
    } finally {
      await stream.cancel()
    }
  })

  it('says why at once when the ending came before the stream', async () => {
    const active = await session('st-3')
    await accountStore.deleteSession('st-3')
    announceEnded(['st-3'], 'password_reset')
    const stream = readStream(openSessionStream(accountStore, active, request()))
    try {
      assert.equal((await stream.next()).event, 'ready')
      assert.deepEqual(await stream.next(), { event: 'ended', data: '{"reason":"password_reset"}' })
      assert.ok(await stream.closes())
    } finally {
      await stream.cancel()
    }
  })

  it('closes without a reason when its time is up, so the browser reconnects', async () => {
    const stream = readStream(openSessionStream(accountStore, await session('st-4'), request(), { maxAgeMs: 30 }))
    try {
      assert.equal((await stream.next()).event, 'ready')
      assert.ok(await stream.closes(), 'closed, with no ended event')
      assert.equal(watcherCount(), 0)
    } finally {
      await stream.cancel()
    }
  })

  it('lets go when the browser goes away, either way it shows', async () => {
    const leaving = new AbortController()
    const aborted = readStream(openSessionStream(accountStore, await session('st-5'), request(leaving.signal)))
    const cancelled = readStream(openSessionStream(accountStore, await session('st-6'), request()))
    assert.equal((await aborted.next()).event, 'ready')
    assert.equal((await cancelled.next()).event, 'ready')
    assert.equal(watcherCount(), 2)
    leaving.abort()
    assert.equal(watcherCount(), 1, 'the request’s abort')
    await cancelled.cancel()
    assert.equal(watcherCount(), 0, 'the reader cancelling')
    await aborted.cancel()

    const gone = new AbortController()
    gone.abort()
    const late = readStream(openSessionStream(accountStore, await session('st-8'), request(gone.signal), { heartbeatMs: 10 }))
    assert.equal(watcherCount(), 0, 'gone before it started: nothing set up')
    assert.equal((await late.next()).event, 'ready')
    assert.ok(await late.closes())
  })

  it('closes every stream on shutdown', async () => {
    const stream = readStream(openSessionStream(accountStore, await session('st-7'), request()))
    try {
      assert.equal((await stream.next()).event, 'ready')
      closeAllStreams()
      assert.ok(await stream.closes())
      assert.equal(watcherCount(), 0)
    } finally {
      await stream.cancel()
    }
  })
})
