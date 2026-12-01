import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { assignSlots, atLimit, kindOf, lineMeta, listLabels, parseLines, selectionPhrase, toggleLine, type LineId } from './lines'

describe('parseLines', () => {
  it('reads a comma list or an array', () => {
    assert.deepEqual(parseLines('food,cat:dining'), ['food', 'cat:dining'])
    assert.deepEqual(parseLines(['food', ' in ']), ['food', 'in'])
  })

  it('drops unknown and repeated ids, and spending categories only', () => {
    assert.deepEqual(parseLines('food,nope,food,cat:nope'), ['food'])
    assert.deepEqual(parseLines('cat:dining'), ['cat:dining'])
    // Money in, savings and debt aren't spending categories.
    assert.deepEqual(parseLines('cat:income'), ['spent'])
    assert.deepEqual(parseLines(['cat:debt', 'cat:groceries']), ['cat:groceries'])
  })

  it('keeps only the first line’s kind', () => {
    assert.deepEqual(parseLines('owed,food,saved'), ['owed', 'saved'])
    assert.deepEqual(parseLines('food,owed,in'), ['food', 'in'])
  })

  it('caps at three', () => {
    assert.deepEqual(parseLines('spent,food,in,left,paid-debt'), ['spent', 'food', 'in'])
  })

  it('falls back to all spending for anything corrupt', () => {
    for (const raw of [undefined, null, 5, '', 'x', ['cat:nope'], {}, [7, false]]) assert.deepEqual(parseLines(raw), ['spent'])
    // A link with nothing usable gives way to what the caller already has.
    assert.deepEqual(parseLines('cat:income,nope', ['food']), ['food'])
    assert.deepEqual(parseLines('cat:income,nope', []), [])
  })
})

describe('toggleLine', () => {
  it('adds a line of the same kind at the end', () => {
    assert.deepEqual(toggleLine(['spent'], 'food'), ['spent', 'food'])
  })

  it('removes a ticked line, and never leaves the chart empty', () => {
    assert.deepEqual(toggleLine(['spent', 'food'], 'spent'), ['food'])
    assert.deepEqual(toggleLine(['food'], 'food'), ['spent'])
    assert.deepEqual(toggleLine(['spent'], 'spent'), ['spent'])
  })

  it('starts over when switching kind', () => {
    assert.deepEqual(toggleLine(['spent', 'food'], 'owed'), ['owed'])
    assert.deepEqual(toggleLine(['owed'], 'cat:dining'), ['cat:dining'])
    // Even at the limit: the other kind replaces, it doesn't add.
    assert.deepEqual(toggleLine(['spent', 'food', 'in'], 'saved'), ['saved'])
  })

  it('refuses a fourth line', () => {
    const three: LineId[] = ['spent', 'food', 'in']
    assert.deepEqual(toggleLine(three, 'left'), three)
    assert.equal(atLimit(three, 'left'), true)
    assert.equal(atLimit(three, 'food'), false)
    assert.equal(atLimit(three, 'owed'), false)
  })
})

describe('assignSlots', () => {
  it('fills the lowest free slots in order', () => {
    assert.deepEqual(assignSlots({}, ['spent', 'food', 'in']), { spent: 0, food: 1, in: 2 })
  })

  it('keeps the slots of lines that stay, so nothing repaints', () => {
    const before = assignSlots({}, ['spent', 'food', 'in'])
    const after = assignSlots(before, ['food', 'in'])
    assert.deepEqual(after, { food: 1, in: 2 })
    // A new line takes the slot that was freed.
    assert.deepEqual(assignSlots(after, ['food', 'in', 'cat:dining']), { food: 1, in: 2, 'cat:dining': 0 })
  })
})

describe('names', () => {
  it('names lines for the picker, the legend and the heading', () => {
    assert.equal(lineMeta('cat:dining').label, 'Eating out')
    assert.equal(lineMeta('cat:entertainment').short, 'Going out')
    assert.equal(lineMeta('food').hint, 'Groceries and eating out')
    assert.equal(kindOf('owed'), 'balance')
    assert.equal(kindOf('cat:home'), 'total')
    assert.equal(selectionPhrase(['spent']), 'all spending')
    assert.equal(selectionPhrase(['food', 'spent', 'paid-debt']), 'food and 2 more')
    assert.equal(selectionPhrase(['spent', 'food']), 'all spending and food')
    assert.equal(selectionPhrase(['cat:health', 'cat:bills']), 'health & fitness and 1 more')
    assert.equal(listLabels(['food', 'spent', 'paid-debt']), 'Food, all spending and paid towards debt')
  })
})
