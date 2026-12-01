import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '~/lib/api'
import { syncMessage } from './sync-message'

describe('the line shown when the bank couldn’t be read', () => {
  it('passes on the server’s own words when the live bank isn’t set up or switched on', () => {
    assert.equal(
      syncMessage(new ApiError('Live bank connections aren’t set up on this server yet.', 'bank_unavailable')),
      'Live bank connections aren’t set up on this server yet. Showing what’s on this device.',
    )
    assert.match(syncMessage(new ApiError('Live bank connections aren’t switched on for this account.', 'feature_off')), /switched on/)
  })

  it('says the bank couldn’t be reached for anything else', () => {
    const expected = 'Couldn’t reach your bank just now. Showing what’s on this device.'
    assert.equal(syncMessage(new ApiError('We couldn’t reach ORORA.', 'network_error')), expected)
    assert.equal(syncMessage(new ApiError('We couldn’t reach your bank just now.', 'bank_unreachable')), expected)
    assert.equal(syncMessage(new Error('boom')), expected)
  })
})
