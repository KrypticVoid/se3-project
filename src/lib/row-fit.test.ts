import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { pageForFirstRow, pageWindow, rowsThatFit } from './row-fit'

describe('rows that fit', () => {
  it('fills the room with whole rows, hairlines between them included', () => {
    // 64px rows with a 1px divider: n rows take 65n - 1.
    assert.equal(rowsThatFit(389, 64, 3, 1), 6, 'six rows take exactly 389px')
    assert.equal(rowsThatFit(388, 64, 3, 1), 5, 'a pixel short of six')
    assert.equal(rowsThatFit(454, 64, 3, 1), 7, 'seven take 454px')
    assert.equal(rowsThatFit(640, 64), 10, 'no gap: plain division')
  })

  it('never shows fewer than the minimum, however little room there is', () => {
    assert.equal(rowsThatFit(100, 64, 3, 1), 3)
    assert.equal(rowsThatFit(0, 64, 3, 1), 3)
    assert.equal(rowsThatFit(-40, 64, 3, 1), 3)
    assert.equal(rowsThatFit(100, 64, 1, 1), 1)
  })

  it('falls back to the minimum when it can’t measure', () => {
    assert.equal(rowsThatFit(500, 0), 3)
    assert.equal(rowsThatFit(Number.NaN, 64), 3)
    assert.equal(rowsThatFit(Number.POSITIVE_INFINITY, 64, 4), 4)
  })
})

describe('the page that holds a row', () => {
  it('counts pages from 1 and rows from 0', () => {
    assert.equal(pageForFirstRow(0, 7), 1)
    assert.equal(pageForFirstRow(6, 7), 1)
    assert.equal(pageForFirstRow(7, 7), 2)
    assert.equal(pageForFirstRow(20, 7), 3)
  })

  it('keeps the row on screen when the fit changes', () => {
    // Page 3 of 5-row pages starts at row 10; with 7-row pages, row 10 is on page 2 (rows 7–13).
    const first = (3 - 1) * 5
    assert.equal(pageForFirstRow(first, 7), 2)
    // And back: page 2 of 7-row pages starts at row 7, which is on page 2 of 5-row pages (rows 5–9).
    assert.equal(pageForFirstRow((2 - 1) * 7, 5), 2)
    // A row that starts a page still starts it when the size divides evenly.
    assert.equal(pageForFirstRow(12, 4), 4)
  })

  it('is page 1 for odd input', () => {
    assert.equal(pageForFirstRow(-3, 7), 1)
    assert.equal(pageForFirstRow(10, 0), 1)
  })
})

describe('page windows', () => {
  it('slices the rows into pages', () => {
    assert.deepEqual(pageWindow(23, 7, 1), { pages: 4, current: 1, first: 0, last: 7 })
    assert.deepEqual(pageWindow(23, 7, 4), { pages: 4, current: 4, first: 21, last: 23 })
  })

  it('never lands past the end, or before the start', () => {
    assert.deepEqual(pageWindow(23, 7, 9), { pages: 4, current: 4, first: 21, last: 23 })
    assert.deepEqual(pageWindow(23, 7, 0), { pages: 4, current: 1, first: 0, last: 7 })
  })

  it('has one empty page when there’s nothing to show', () => {
    assert.deepEqual(pageWindow(0, 7, 3), { pages: 1, current: 1, first: 0, last: 0 })
  })
})
