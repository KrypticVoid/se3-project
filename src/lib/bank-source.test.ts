import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { bankSourceFor, liveBankPath } from './bank-source'

const on = { 'live-bank': true }
const off = { 'live-bank': false }

describe('where the bank data comes from', () => {
  it('follows the live-bank flag for a signed-in account', () => {
    assert.equal(bankSourceFor({ demo: false }, off, true), 'simulated')
    assert.equal(bankSourceFor({ demo: false }, on, true), 'live')
  })

  it('keeps the demo account and signed-out pages on the simulated bank, whatever the flag says', () => {
    assert.equal(bankSourceFor({ demo: true }, on, true), 'simulated')
    assert.equal(bankSourceFor(null, on, true), 'simulated')
  })

  it('uses the live bank for everyone in a build without the simulated one', () => {
    assert.equal(bankSourceFor({ demo: false }, off, false), 'live')
    assert.equal(bankSourceFor({ demo: true }, off, false), 'live')
  })

  it('sends the bank’s routes to ORORA’s server under /api/bank/, query and all', () => {
    assert.equal(liveBankPath('/api/transactions?from=2026-11-01&to=2026-11-30'), '/api/bank/transactions?from=2026-11-01&to=2026-11-30')
    assert.equal(liveBankPath('/api/connections/con_1/approve'), '/api/bank/connections/con_1/approve')
  })
})
