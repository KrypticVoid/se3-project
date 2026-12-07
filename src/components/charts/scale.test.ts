import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { balanceScale, niceScale } from './scale'

describe('niceScale', () => {
  it('starts at zero and steps cleanly to just past the top', () => {
    const scale = niceScale(0, 53_849_00)
    assert.deepEqual(scale.ticks, [0, 20_000_00, 40_000_00, 60_000_00])
    assert.equal(scale.bottom, 0)
    assert.equal(scale.top, 60_000_00)
  })

  it('reaches below zero for totals that dip, with zero among the ticks', () => {
    const scale = niceScale(-53_000_00, 12_000_00)
    assert.ok(scale.ticks.includes(0))
    assert.ok(scale.bottom <= -53_000_00)
    assert.ok(scale.top >= 12_000_00)
    assert.ok(scale.ticks.length <= 5)
  })

  it('gives an empty chart a usable axis', () => {
    const scale = niceScale(0, 0)
    assert.equal(scale.bottom, 0)
    assert.ok(scale.top > 0)
  })
})

describe('balanceScale', () => {
  it('raises the floor for a big balance, but keeps at least a fifth of the top in view', () => {
    const scale = balanceScale(82_000_00, 85_000_00)
    assert.ok(scale.bottom > 0)
    assert.ok(scale.bottom <= 82_000_00)
    assert.ok(scale.top >= 85_000_00)
    assert.ok(scale.top - scale.bottom >= 0.2 * scale.top)
  })

  it('never puts the floor between zero and one span: it drops to zero instead', () => {
    for (const [min, max] of [
      [0, 200_000],
      [20_000_00, 50_000_00],
      [1_000_00, 3_000_00],
      [82_000_00, 85_000_00],
      [170_000, 200_000],
      [100_000_00, 125_000_00],
      [5, 5],
    ] as const) {
      const scale = balanceScale(min, max)
      const span = Math.max(max - min, 0.2 * max)
      assert.ok(scale.bottom === 0 || scale.bottom >= span, `${min}–${max} floors at ${scale.bottom}`)
      assert.ok(scale.bottom <= min && scale.top >= max)
    }
  })

  it('starts a balance that reaches zero at zero', () => {
    assert.equal(balanceScale(0, 150_000).bottom, 0)
  })
})
