import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { AccountData } from './account-data'
import { cachedAccount, FRESH_FOR_MS } from './account-source'
import { SignedOutError, type OpenSession } from './session'

const session = { origin: 'http://localhost:3999', cookie: 'orora_session=t', user: { id: 'u1' } } as OpenSession
const data = (label: string) => ({ label }) as unknown as AccountData

describe('the account the tools read', () => {
  it('loads once a minute, however many questions come in between', async () => {
    let clock = 0
    let opens = 0
    let loads = 0
    const account = cachedAccount(
      async () => (opens++, session),
      async () => data(`load ${++loads}`),
      () => clock,
    )
    await Promise.all([account(), account(), account()])
    clock = FRESH_FOR_MS - 1
    await account()
    assert.equal(loads, 1)
    clock = FRESH_FOR_MS
    assert.deepEqual(await account(), data('load 2'))
    assert.equal(opens, 1)
  })

  it('opens the session again after it ended, so signing in again needs no restart', async () => {
    let opens = 0
    let signedIn = false
    const account = cachedAccount(
      async () => {
        opens++
        if (!signedIn) throw new SignedOutError()
        return session
      },
      async () => data('fresh'),
    )
    await assert.rejects(account(), SignedOutError)
    signedIn = true
    assert.deepEqual(await account(), data('fresh'))
    assert.equal(opens, 2)
  })

  it('drops a session the server ended while it was open', async () => {
    let opens = 0
    let ended = true
    const account = cachedAccount(
      async () => (opens++, session),
      async () => {
        if (ended) throw new SignedOutError()
        return data('after')
      },
    )
    await assert.rejects(account(), SignedOutError)
    ended = false
    await account()
    assert.equal(opens, 2)
  })
})
