import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ChartLine, Dashboard } from '~/lib/spending/insights'
import { balanceMove } from './balance-move'

/** Money is written with non-breaking spaces; the expected strings use plain ones. */
const plain = (text: string | null) => text?.replace(/[\u00a0\u202f]/g, ' ') ?? null

describe('balanceMove', () => {
  const dashboard = {
    window: { chart: { from: '2026-11-01' } },
    series: { buckets: [{ to: '2026-11-07' }, { to: '2026-11-14' }, { to: '2026-11-21' }] },
  } as unknown as Dashboard
  const line = (values: (number | null)[], start: number | null, since: string | null = null): ChartLine => ({
    id: 'owed',
    kind: 'balance',
    start,
    values,
    previous: null,
    steps: null,
    counts: null,
    joins: [],
    since,
  })

  it('measures from the day before the chart when the balance was tracked before it', () => {
    assert.equal(plain(balanceMove(line([90_000, 80_000, null], 100_000), dashboard)), 'R 200 less since 31 Oct')
  })

  it('measures from when tracking began inside the chart', () => {
    assert.equal(plain(balanceMove(line([null, 50_000, 70_000], null, '2026-11-10'), dashboard)), 'R 200 more since 10 Nov')
    // No start day known: the end of the first step it was tracked in.
    assert.equal(plain(balanceMove(line([null, 50_000, 70_000], null), dashboard)), 'R 200 more since 14 Nov')
  })

  it('says when nothing moved', () => {
    assert.equal(balanceMove(line([100_000, 100_000], 100_000), dashboard), 'no change since 31 Oct')
  })

  it('shows cents when the move is less than a rand', () => {
    assert.equal(plain(balanceMove(line([100_000, 99_970], 100_000), dashboard)), 'R 0,30 less since 31 Oct')
  })

  it('reads the last tracked value even when later steps have none', () => {
    assert.equal(plain(balanceMove(line([null, 50_000, 65_000, null], null, '2026-11-10'), dashboard)), 'R 150 more since 10 Nov')
  })

  it('says nothing when tracking began at the last step, or never did', () => {
    assert.equal(balanceMove(line([null, null, 70_000], null), dashboard), null)
    assert.equal(balanceMove(line([null, null, null], null), dashboard), null)
  })
})
