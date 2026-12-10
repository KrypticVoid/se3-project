import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { foldParts } from './fold-parts'

describe('foldParts', () => {
  const parts = [
    { key: 'groceries', name: 'Groceries', amount: 5_000 },
    { key: 'dining', name: 'Eating out', amount: 3_000 },
    { key: 'transport', name: 'Transport', amount: 1_500 },
    { key: 'other', name: 'Other', amount: 500 },
  ]

  it('names the biggest few with their share and folds the rest into one part', () => {
    const folded = foldParts(parts, 10_000, 2)
    assert.deepEqual(
      folded.map((part) => [part.key, part.name, part.amount, part.detail, part.rest ?? false]),
      [
        ['groceries', 'Groceries', 5_000, '50%', false],
        ['dining', 'Eating out', 3_000, '30%', false],
        ['rest', '2 more', 2_000, '20%', true],
      ],
    )
  })

  it('leaves nothing to fold when every part is named', () => {
    assert.deepEqual(
      foldParts(parts, 10_000, 4).map((part) => part.key),
      ['groceries', 'dining', 'transport', 'other'],
    )
  })

  it('describes named parts its own way when asked, and the rest by its share', () => {
    const folded = foldParts(parts, 10_000, 1, (part) => `about ${part.name}`)
    assert.equal(folded[0]!.detail, 'about Groceries')
    assert.equal(folded[1]!.detail, '50%')
  })

  it('gives no share of nothing', () => {
    assert.equal(foldParts(parts, 0, 1)[0]!.detail, '')
  })
})
