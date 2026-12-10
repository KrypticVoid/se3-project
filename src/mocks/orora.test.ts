import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ORORA_CONNECTION_ID } from '~/lib/banking/schema'
import type { Account } from '~/lib/spending/schema'
import { defaultOroraLink, linkedOroraIds, ORORA_LINKED_BEFORE, ororaConnection, ororaLinkFor } from './orora'

const accounts: Account[] = [
  { id: 'acc_x_chq', name: 'Everyday cheque', kind: 'cheque', mask: '2411', balance: 100, institution: 'ORORA', origin: 'orora' },
  { id: 'acc_x_cc', name: 'Credit card', kind: 'credit', mask: '8749', balance: -100, institution: 'ORORA', origin: 'orora' },
]

describe('ORORA Bank as a connection', () => {
  it('starts linked for the demo and for accounts made before the change, and not for newer ones', () => {
    assert.equal(defaultOroraLink({ createdAt: '2026-11-30T09:00:00.000Z', demo: true }).linked, true)
    assert.equal(defaultOroraLink({ createdAt: '2026-01-15T09:00:00.000Z' }).linked, true)
    // Release day: these signed up while ORORA Bank was always there, and must keep it.
    assert.equal(defaultOroraLink({ createdAt: '2026-11-30T15:00:00.000Z' }).linked, true)
    assert.equal(defaultOroraLink({ createdAt: '2026-12-01T23:59:59.999Z' }).linked, true)
    assert.equal(defaultOroraLink({ createdAt: ORORA_LINKED_BEFORE }).linked, false)
    assert.equal(defaultOroraLink({ createdAt: '2026-12-03T09:00:00.000Z' }).linked, false)
  })

  it('takes the customer’s own choice over the default', () => {
    const stored = { linked: false, linkedAccountIds: null, since: '2026-01-15T09:00:00.000Z' }
    assert.equal(ororaLinkFor({ createdAt: '2026-01-15T09:00:00.000Z' }, stored), stored)
    assert.equal(ororaLinkFor({ createdAt: '2026-01-15T09:00:00.000Z' }, undefined).linked, true)
  })

  it('syncs every account, the chosen ones, or none once removed', () => {
    const since = '2026-01-15T09:00:00.000Z'
    assert.deepEqual([...linkedOroraIds({ linked: true, linkedAccountIds: null, since }, accounts)], ['acc_x_chq', 'acc_x_cc'])
    assert.deepEqual([...linkedOroraIds({ linked: true, linkedAccountIds: ['acc_x_chq', 'acc_gone'], since }, accounts)], ['acc_x_chq'])
    assert.deepEqual([...linkedOroraIds({ linked: false, linkedAccountIds: null, since }, accounts)], [])
  })

  it('shows as an ordinary connection that never needs renewing, and not at all once removed', () => {
    const since = '2026-01-15T09:00:00.000Z'
    const connection = ororaConnection({ linked: true, linkedAccountIds: ['acc_x_cc'], since }, accounts, '2026-11-30T10:00:00.000Z')
    assert.equal(connection?.id, ORORA_CONNECTION_ID)
    assert.equal(connection?.status, 'active')
    assert.equal(connection?.institutionName, 'ORORA Bank')
    assert.deepEqual(connection?.available, accounts)
    assert.deepEqual(connection?.linkedAccountIds, ['acc_x_cc'])
    assert.ok(Date.parse(connection!.consentExpiresAt) > Date.parse('2100-01-01'))
    assert.equal(ororaConnection({ linked: false, linkedAccountIds: null, since }, accounts), null)
  })

  it('is unfinished while approved with no accounts chosen yet', () => {
    const connection = ororaConnection({ linked: true, linkedAccountIds: [], since: '2026-11-30T10:00:00.000Z' }, accounts)
    assert.deepEqual(connection?.linkedAccountIds, [])
  })
})
