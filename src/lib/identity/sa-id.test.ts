import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ageOn, passesLuhn, readSaId } from './sa-id'

const TODAY = '2026-12-10'

/** Twelve digits plus the Luhn check digit that makes them valid. */
function withCheckDigit(first12: string) {
  for (let digit = 0; digit <= 9; digit++) if (passesLuhn(first12 + digit)) return first12 + digit
  throw new Error('unreachable')
}

describe('readSaId', () => {
  it('reads the birth date and citizenship from a valid number', () => {
    assert.deepEqual(readSaId('8001015009087', TODAY), { ok: true, details: { dateOfBirth: '1980-01-01', citizenship: 'citizen' } })
    const resident = withCheckDigit('950615512318')
    assert.deepEqual(readSaId(resident, TODAY), { ok: true, details: { dateOfBirth: '1995-06-15', citizenship: 'resident' } })
  })

  it('ignores the spaces and dashes people type between groups', () => {
    assert.equal(readSaId('800101 5009 087', TODAY).ok, true)
    assert.equal(readSaId('800101-5009-08-7', TODAY).ok, true)
  })

  it('puts a two-digit year in the century that makes it past', () => {
    const born2001 = withCheckDigit('010101580008')
    assert.deepEqual(readSaId(born2001, TODAY), { ok: true, details: { dateOfBirth: '2001-01-01', citizenship: 'citizen' } })
    const born1930 = withCheckDigit('300101580008')
    assert.deepEqual(readSaId(born1930, TODAY), { ok: true, details: { dateOfBirth: '1930-01-01', citizenship: 'citizen' } })
  })

  it('names the first thing wrong', () => {
    assert.deepEqual(readSaId('800101500908', TODAY), { ok: false, problem: 'length' })
    assert.deepEqual(readSaId('80010150090877', TODAY), { ok: false, problem: 'length' })
    assert.deepEqual(readSaId('80010150090A7', TODAY), { ok: false, problem: 'length' })
    assert.deepEqual(readSaId(withCheckDigit('800231500908'), TODAY), { ok: false, problem: 'date' })
    assert.deepEqual(readSaId(withCheckDigit('801301500908'), TODAY), { ok: false, problem: 'date' })
    assert.deepEqual(readSaId(withCheckDigit('800101500938'), TODAY), { ok: false, problem: 'citizenship' })
    assert.deepEqual(readSaId('8001015009088', TODAY), { ok: false, problem: 'checksum' })
  })

  it('accepts 29 February only in a leap year', () => {
    assert.equal(readSaId(withCheckDigit('000229500908'), TODAY).ok, true)
    assert.deepEqual(readSaId(withCheckDigit('010229500908'), TODAY), { ok: false, problem: 'date' })
  })
})

describe('ageOn', () => {
  it('counts a birthday only once it has come', () => {
    assert.equal(ageOn('2008-12-10', TODAY), 18)
    assert.equal(ageOn('2008-12-11', TODAY), 17)
  })
})
