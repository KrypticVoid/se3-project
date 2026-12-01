import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AI_DEFAULTS, changeAi, effectiveAi, newerAi, parseAiChoices, type AiChoices } from './mode'

const choices = (over: Partial<AiChoices> = {}): AiChoices => ({ ...AI_DEFAULTS, ...over })

describe('reading stored AI choices', () => {
  it('starts a new account with AI on, the read unanswered and sorting off', () => {
    assert.deepEqual(parseAiChoices(undefined), { on: true, read: null, sort: false, changedAt: 0 })
    assert.deepEqual(parseAiChoices(null), AI_DEFAULTS)
  })

  it('falls back to the defaults for garbled or wrong-typed input', () => {
    assert.deepEqual(parseAiChoices('nonsense'), AI_DEFAULTS)
    assert.deepEqual(parseAiChoices(42), AI_DEFAULTS)
    assert.deepEqual(parseAiChoices([]), AI_DEFAULTS)
    assert.deepEqual(parseAiChoices({ on: 'yes', read: 1, sort: 'no', changedAt: -5 }), AI_DEFAULTS)
  })

  it('keeps the fields that are fine when only some are garbled', () => {
    assert.deepEqual(parseAiChoices({ on: false, read: 'maybe', sort: true, changedAt: 1.5 }), { on: false, read: null, sort: true, changedAt: 0 })
  })

  it('keeps a well-formed copy as it is', () => {
    const stored = { on: false, read: true, sort: true, changedAt: 1_700_000_000_000 }
    assert.deepEqual(parseAiChoices(stored), stored)
  })

  it('carries over the per-device choices from before AI mode', () => {
    assert.deepEqual(parseAiChoices(undefined, { aiRead: true, aiSort: true }), { on: true, read: true, sort: true, changedAt: 0 })
    assert.deepEqual(parseAiChoices(undefined, { aiRead: false }), { on: true, read: false, sort: false, changedAt: 0 })
    assert.deepEqual(parseAiChoices(undefined, { aiRead: 'true', aiSort: 1 }), AI_DEFAULTS)
  })

  it('ignores the old choices once the account has its own', () => {
    const own = { on: true, read: false, sort: false, changedAt: 10 }
    assert.deepEqual(parseAiChoices(own, { aiRead: true, aiSort: true }), own)
  })
})

describe('what the flag and the switch add up to', () => {
  it('hides everything when the flag is off, whatever was chosen', () => {
    assert.deepEqual(effectiveAi(false, choices({ on: true, read: true, sort: true })), { available: false, on: false, read: false, sort: false })
  })

  it('turns everything off with the switch, but keeps the choices underneath', () => {
    const before = choices({ on: true, read: true, sort: true })
    const off = changeAi(before, { on: false }, 1000)
    assert.deepEqual(effectiveAi(true, off), { available: true, on: false, read: false, sort: false })
    assert.equal(off.read, true)
    assert.equal(off.sort, true)
    // Back on: the read and sorting are as they were.
    const on = changeAi(off, { on: true }, 2000)
    assert.deepEqual(effectiveAi(true, on), { available: true, on: true, read: true, sort: true })
  })

  it('never answers the read or sorting just because AI was turned on', () => {
    const off = choices({ on: false })
    const on = changeAi(off, { on: true }, 5)
    assert.deepEqual(effectiveAi(true, on), { available: true, on: true, read: null, sort: false })
  })

  it('passes the choices through when it’s on', () => {
    assert.deepEqual(effectiveAi(true, choices({ read: null })).read, null)
    assert.deepEqual(effectiveAi(true, choices({ read: false, sort: true })), { available: true, on: true, read: false, sort: true })
  })
})

describe('changing the choices', () => {
  it('stamps the change with the time', () => {
    assert.equal(changeAi(AI_DEFAULTS, { on: false }, 1234).changedAt, 1234)
  })

  it('always moves forward, even if this device’s clock is behind', () => {
    const ahead = choices({ changedAt: 9_000 })
    assert.equal(changeAi(ahead, { sort: true }, 100).changedAt, 9_001)
  })
})

describe('joining this device’s choices with the backup’s', () => {
  it('takes the one changed last', () => {
    const older = choices({ on: false, changedAt: 100 })
    const newer = choices({ on: true, read: true, changedAt: 200 })
    assert.deepEqual(newerAi(older, newer), newer)
    assert.deepEqual(newerAi(newer, older), newer)
  })

  it('lets off win when both changed at the same moment', () => {
    const on = choices({ on: true, read: true, sort: true, changedAt: 50 })
    const off = choices({ on: false, read: true, sort: true, changedAt: 50 })
    assert.deepEqual(newerAi(on, off), off)
    assert.deepEqual(newerAi(off, on), off)
  })

  it('takes the more private answer for each choice on a tie', () => {
    const a = choices({ read: true, sort: true, changedAt: 7 })
    const b = choices({ read: null, sort: false, changedAt: 7 })
    assert.deepEqual(newerAi(a, b), { on: true, read: null, sort: false, changedAt: 7 })
    assert.equal(newerAi(choices({ read: false, changedAt: 7 }), choices({ read: null, changedAt: 7 })).read, false)
  })

  it('leaves two untouched copies at the defaults', () => {
    assert.deepEqual(newerAi(AI_DEFAULTS, AI_DEFAULTS), AI_DEFAULTS)
  })
})
