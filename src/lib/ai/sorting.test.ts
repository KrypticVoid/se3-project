import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clip, keepAmountsWhole, tidyRead } from './read'
import { maskForModel, sortItems, sortRequestSchema, tidySort } from './sorting'

describe('statement sorting requests', () => {
  it('hides long numbers (references, accounts, cards) and keeps short ones', () => {
    assert.equal(maskForModel('POS PURCHASE CHECKERS 4412 3345 9921 1234'), 'POS PURCHASE CHECKERS #')
    assert.equal(maskForModel('EFT REF 0045512398 J SMITH'), 'EFT REF # J SMITH')
    assert.equal(maskForModel('ENGEN N1 CITY 24H'), 'ENGEN N1 CITY 24H')
    assert.equal(maskForModel('7-ELEVEN 123'), '7-ELEVEN 123')
    assert.ok(maskForModel('x'.repeat(200)).length <= 80)
  })

  it('asks once per merchant and maps the answer back to every row', () => {
    const rows = [
      { key: 0, merchant: 'Mr D Food', description: 'MR D FOOD ORDER 5531', amount: -21400 },
      { key: 1, merchant: 'Takealot.com', description: 'TAKEALOT.COM', amount: -134900 },
      { key: 2, merchant: 'MR D  food', description: 'MR D FOOD ORDER 5532', amount: -9900 },
    ]
    const known = [
      { merchant: 'Woolworths', category: 'groceries' as const, count: 12, lastAmount: 30000 },
      { merchant: 'Netflix', category: 'subscriptions' as const, count: 3, lastAmount: 19900 },
    ]
    const { request, rowsFor } = sortItems(rows, known)
    assert.deepEqual(request.items, [
      { id: '0', text: 'MR D FOOD ORDER #', amount: -214 },
      { id: '1', text: 'Takealot.com', amount: -1349 },
    ])
    assert.deepEqual(rowsFor.get('0'), [0, 2])
    assert.deepEqual(rowsFor.get('1'), [1])
    assert.deepEqual(request.examples.map((example) => example.merchant), ['Woolworths', 'Netflix'], 'most-used merchants first')
    assert.ok(sortRequestSchema.safeParse(request).success, 'the request passes the server’s own check')
  })

  it('keeps one answer per item asked about', () => {
    const asked = [{ id: '0', text: 'a', amount: -1 }]
    const tidy = tidySort(asked, {
      results: [
        { id: '0', category: 'dining', confidence: 'high' },
        { id: '0', category: 'travel', confidence: 'low' },
        { id: '7', category: 'home', confidence: 'high' },
      ],
    })
    assert.deepEqual(tidy, [{ id: '0', category: 'dining', confidence: 'high' }])
  })
})

describe('ORORA’s read', () => {
  it('cuts long text at a word, with an ellipsis', () => {
    assert.equal(clip('short', 10), 'short')
    assert.equal(clip('Groceries are up a lot this month, mostly at Checkers', 30), 'Groceries are up a lot this…')
    assert.equal(clip('  spaced   out  ', 20), 'spaced out')
  })

  it('keeps amounts on one line', () => {
    assert.equal(keepAmountsWhole('mostly R 14 262 at Checkers, 2 024 times'), 'mostly R\u00a014\u00a0262 at Checkers, 2\u00a0024 times')
    assert.equal(keepAmountsWhole('R 1 250 000'), 'R\u00a01\u00a0250\u00a0000')
    assert.equal(keepAmountsWhole('on 3 Nov, 12 purchases'), 'on 3 Nov, 12 purchases')
  })

  it('drops empty notes and keeps at most four notes and three questions', () => {
    const note = { tone: 'neutral' as const, title: 'A note', body: 'Some detail.', category: 'none' as const, followUp: 'Why?' }
    const read = tidyRead({
      headline: 'All steady.',
      notes: [note, { ...note, title: '' }, note, note, note, note],
      questions: ['One?', 'Two?', 'Three?', 'Four?'],
    })
    assert.equal(read.notes.length, 4)
    assert.deepEqual(read.notes.map((item) => item.id), ['ai-0', 'ai-1', 'ai-2', 'ai-3'])
    assert.equal(read.notes[0]!.category, undefined)
    assert.deepEqual(read.questions, ['One?', 'Two?', 'Three?'])
  })
})
