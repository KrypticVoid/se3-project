import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AUTO_PICK, matchMerchants, suggestCategories, type MerchantHint } from './classify'

const history: MerchantHint[] = [
  { merchant: 'Woolworths Food', category: 'groceries', count: 30, lastAmount: 76200 },
  { merchant: 'Woolworths', category: 'shopping', count: 5, lastAmount: 54700 },
  { merchant: 'Netflix', category: 'subscriptions', count: 12, lastAmount: 19900 },
]

describe('suggestCategories', () => {
  it('prefers the customer’s own history', () => {
    const [best] = suggestCategories('woolworths food', history)
    assert.equal(best?.category, 'groceries')
    assert.ok((best?.confidence ?? 0) > 0.9)
  })
  it('falls back to keyword rules for new merchants', () => {
    assert.equal(suggestCategories('Pizza Perfect', history)[0]?.category, 'dining')
    assert.equal(suggestCategories('Sasol Fuel', history)[0]?.category, 'transport')
  })
  it('matches whole words only', () => {
    assert.equal(suggestCategories('Gym training', history)[0]?.category, 'health')
    assert.notEqual(suggestCategories('Current account fee', history)[0]?.category, 'home')
  })
  it('only suggests, without auto-picking, when rules disagree', () => {
    const suggestions = suggestCategories('coffee at the cinema', history)
    assert.ok(suggestions.length >= 2)
    assert.ok(suggestions.every((suggestion) => suggestion.confidence < AUTO_PICK))
  })
  it('stays quiet on too little input or no match', () => {
    assert.deepEqual(suggestCategories('w', history), [])
    assert.deepEqual(suggestCategories('zzqx', history), [])
  })
})

describe('matchMerchants', () => {
  it('ranks prefix matches first, then by how often they were used', () => {
    assert.deepEqual(
      matchMerchants('wool', history).map((hint) => hint.merchant),
      ['Woolworths Food', 'Woolworths'],
    )
  })
})
