import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseRandsToCents } from './money'

describe('parseRandsToCents', () => {
  it('accepts the ways people type rands', () => {
    assert.equal(parseRandsToCents('250'), 25000)
    assert.equal(parseRandsToCents('99,95'), 9995)
    assert.equal(parseRandsToCents('1 250.5'), 125050)
    assert.equal(parseRandsToCents('R 40'), 4000)
  })
  it('rejects anything else', () => {
    assert.equal(parseRandsToCents(''), null)
    assert.equal(parseRandsToCents('12.345'), null)
    assert.equal(parseRandsToCents('-5'), null)
    assert.equal(parseRandsToCents('ten'), null)
  })
})
