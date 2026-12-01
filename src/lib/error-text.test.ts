import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { errorText } from './error-text'

describe('errorText', () => {
  it('shows an error’s own message', () => {
    assert.equal(errorText(new Error('That name is taken.')), 'That name is taken.')
  })

  it('never shows an empty message', () => {
    assert.equal(errorText(new Error('')), 'Something went wrong. Please try again.')
    assert.equal(errorText(new Error(''), 'That didn’t save.'), 'That didn’t save.')
  })

  it('falls back for anything that isn’t an Error', () => {
    assert.equal(errorText('nope'), 'Something went wrong. Please try again.')
    assert.equal(errorText(undefined, 'That didn’t save.'), 'That didn’t save.')
  })
})
