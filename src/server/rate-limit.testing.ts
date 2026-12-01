import assert from 'node:assert/strict'
import { it } from 'node:test'
import type { Limiter } from './rate-limit.server'

/** What every limiter must do, whether it counts in memory or in Postgres. */
export function limiterContract(make: () => Promise<Limiter>) {
  it('blocks after the limit until the window passes', async () => {
    const limiter = await make()
    const rule = { limit: 2, windowMs: 1_000 }
    assert.equal(await limiter.take('k', rule, 0), null)
    assert.equal(await limiter.take('k', rule, 10), null)
    assert.equal(await limiter.take('k', rule, 20), 1)
    assert.equal(await limiter.take('k', rule, 1_000), null, 'a new window')
  })

  it('counts nothing for a cost that does not fit, so a smaller one still can', async () => {
    const limiter = await make()
    const rule = { limit: 10, windowMs: 60_000 }
    assert.equal(await limiter.take('bytes', rule, 0, 6), null)
    assert.equal(await limiter.take('bytes', rule, 1, 6), 60)
    assert.equal(await limiter.take('bytes', rule, 2, 4), null)
    assert.equal(await limiter.take('bytes', rule, 3, 1), 60)
    assert.equal(await limiter.take('huge', rule, 0, 11), 60, 'more than the whole limit never fits')
  })

  it('counts only failures where asked, and forgets them when cleared', async () => {
    const limiter = await make()
    const rule = { limit: 2, windowMs: 60_000 }
    await limiter.fail('a', rule, 0)
    assert.equal(await limiter.blocked('a', rule, 1), null)
    await limiter.fail('a', rule, 2)
    assert.equal(await limiter.blocked('a', rule, 3), 60)
    assert.equal(await limiter.blocked('a', rule, 60_000), null, 'the window is over')
    await limiter.fail('a', rule, 60_001)
    await limiter.fail('a', rule, 60_002)
    await limiter.clear('a')
    assert.equal(await limiter.blocked('a', rule, 60_003), null)
  })

  it('keeps each key to itself', async () => {
    const limiter = await make()
    const rule = { limit: 1, windowMs: 60_000 }
    assert.equal(await limiter.take('one', rule, 0), null)
    assert.equal(await limiter.take('two', rule, 0), null)
    assert.equal(await limiter.take('one', rule, 1), 60)
    assert.equal(await limiter.blocked('three', rule, 1), null)
  })
}
