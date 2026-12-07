import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { IDLE_SIGN_OUT_MS } from './auth'
import { IDLE_WARNING_MS, idleState, sameIdleState } from './session-idle'

describe('idleState', () => {
  const start = Date.UTC(2026, 11, 4, 9)

  it('stays quiet until a minute before the limit', () => {
    assert.deepEqual(idleState(start, start), { phase: 'active' })
    assert.deepEqual(idleState(start, start + IDLE_SIGN_OUT_MS - IDLE_WARNING_MS - 1), { phase: 'active' })
  })

  it('counts down the last minute in whole seconds', () => {
    assert.deepEqual(idleState(start, start + IDLE_SIGN_OUT_MS - IDLE_WARNING_MS), { phase: 'warning', secondsLeft: 60 })
    assert.deepEqual(idleState(start, start + IDLE_SIGN_OUT_MS - 1_500), { phase: 'warning', secondsLeft: 2 })
  })

  it('ends at the limit', () => {
    assert.deepEqual(idleState(start, start + IDLE_SIGN_OUT_MS), { phase: 'ended' })
    assert.deepEqual(idleState(start, start + 2 * IDLE_SIGN_OUT_MS), { phase: 'ended' })
  })

  it('tells a new second of the countdown from the same one', () => {
    assert.ok(sameIdleState({ phase: 'warning', secondsLeft: 5 }, { phase: 'warning', secondsLeft: 5 }))
    assert.ok(!sameIdleState({ phase: 'warning', secondsLeft: 5 }, { phase: 'warning', secondsLeft: 4 }))
    assert.ok(!sameIdleState({ phase: 'active' }, { phase: 'ended' }))
  })
})
