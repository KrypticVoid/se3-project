import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mergeSetting } from './merge'
import type { Budget, Goal } from './schema'

const budget = (id: string, limit: number): Budget => ({ id, name: '', category: 'dining', limit, period: { kind: 'monthly' } })
const goal = (id: string): Goal => ({ id, name: id, kind: 'save', target: 100_000, startAmount: 0, createdAt: '2026-11-01' })

describe('joining a device copy with the backup', () => {
  it('keeps everything in either, and the backup’s version of anything in both', () => {
    const merged = mergeSetting('budgets', [budget('a', 100), budget('b', 200)], [budget('b', 999), budget('c', 300)])
    assert.deepEqual(
      merged.map((b) => [b.id, b.limit]),
      [
        ['a', 100],
        ['b', 200],
        ['c', 300],
      ],
    )
  })

  it('joins category changes the same way', () => {
    assert.deepEqual(mergeSetting('overrides', { t1: 'dining', t2: 'groceries' }, { t2: 'transport', t3: 'shopping' }), {
      t1: 'dining',
      t2: 'groceries',
      t3: 'shopping',
    })
  })

  it('never makes a list longer than it may be', () => {
    const backup = Array.from({ length: 25 }, (_, i) => goal(`b${i}`))
    const mine = Array.from({ length: 10 }, (_, i) => goal(`m${i}`))
    assert.equal(mergeSetting('goals', backup, mine).length, 30)
  })
})
