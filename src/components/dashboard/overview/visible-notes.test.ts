import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { visibleNotes } from './visible-notes'

describe('visibleNotes', () => {
  const notes = ['a', 'b', 'c']

  it('shows the first few until asked for all', () => {
    assert.deepEqual(visibleNotes(notes, 2, false), ['a', 'b'])
    assert.deepEqual(visibleNotes(notes, 2, true), notes)
  })

  it('shows every note when there is no limit', () => {
    assert.deepEqual(visibleNotes(notes, undefined, false), notes)
  })

  it('never takes a negative limit as counting from the end', () => {
    assert.deepEqual(visibleNotes(notes, -1, false), [])
  })
})
