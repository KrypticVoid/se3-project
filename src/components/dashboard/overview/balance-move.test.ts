import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addDays, formatDay } from '~/lib/dates'
import { formatMoneyWholeOrCents } from '~/lib/money'
import type { ChartLine, Dashboard } from '~/lib/spending/insights'
import { balanceMove } from './balance-move'

describe('balanceMove', () => {
  const d = {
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
    assert.equal(balanceMove(line([90_000, 80_000, null], 100_000), d), `${formatMoneyWholeOrCents(20_000)} less since ${formatDay(addDays('2026-11-01', -1))}`)
  })

  it('measures from when tracking began inside the chart', () => {
    assert.equal(balanceMove(line([null, 50_000, 70_000], null, '2026-11-10'), d), `${formatMoneyWholeOrCents(20_000)} more since ${formatDay('2026-11-10')}`)
    // No start day known: the end of the first step it was tracked in.
    assert.equal(balanceMove(line([null, 50_000, 70_000], null), d), `${formatMoneyWholeOrCents(20_000)} more since ${formatDay('2026-11-14')}`)
  })

  it('says when nothing moved', () => {
    assert.equal(balanceMove(line([100_000, 100_000], 100_000), d), `no change since ${formatDay('2026-10-31')}`)
  })

  it('says nothing when tracking began at the last step, or never did', () => {
    assert.equal(balanceMove(line([null, null, 70_000], null), d), null)
    assert.equal(balanceMove(line([null, null, null], null), d), null)
  })
})
