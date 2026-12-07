import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CHANGED_SINCE, checkAsShown, rememberAnswer } from './approved'
import type { Proposal } from './proposals'

const card = (title: string, lines: string[] = ['Dining · R 2 500 a month']): Proposal => ({
  title,
  lines,
  note: null,
  confirm: 'Set budget',
  removes: false,
  problem: null,
})

describe('changes Ask ORORA makes', () => {
  it('go ahead when the card still reads as it did when answered', () => {
    rememberAnswer('call_1', card('Set this budget?'))
    assert.doesNotThrow(() => checkAsShown('call_1', card('Set this budget?')))
  })

  it('stop when the change would now be a different one', () => {
    rememberAnswer('call_2', card('Set this budget?'))
    assert.throws(() => checkAsShown('call_2', card('Change this budget?')), { message: CHANGED_SINCE })
    rememberAnswer('call_3', card('Set this budget?'))
    assert.throws(() => checkAsShown('call_3', card('Set this budget?', ['Dining · R 3 000 a month'])), { message: CHANGED_SINCE })
  })

  it('stop without an answered card, and answer each card once', () => {
    assert.throws(() => checkAsShown(undefined, card('Set this budget?')), { message: CHANGED_SINCE })
    assert.throws(() => checkAsShown('never_shown', card('Set this budget?')), { message: CHANGED_SINCE })
    rememberAnswer('call_4', card('Set this budget?'))
    checkAsShown('call_4', card('Set this budget?'))
    assert.throws(() => checkAsShown('call_4', card('Set this budget?')), { message: CHANGED_SINCE })
  })

  it('stop when a card that couldn’t be done could be now', () => {
    rememberAnswer('call_5', { ...card('This can’t be done', []), problem: 'There’s already a goal called “Trip”.' })
    assert.throws(() => checkAsShown('call_5', card('Start this savings goal?')), { message: CHANGED_SINCE })
  })
})
