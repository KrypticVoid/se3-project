import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  CURRENCY_SIGN,
  MINUS,
  formatMoney,
  formatMoneyCompact,
  formatMoneyInput,
  formatMoneyWhole,
  formatMoneyWholeOrCents,
  formatSignedMoney,
  formatSignedMoneyWhole,
  parseMoneyInput,
  parseRandsToCents,
  roundCents,
  roundDownCents,
  roundToRand,
  roundUpCents,
  sanitizeMoneyEdit,
  sanitizeMoneyTyping,
  tidyMoneyInput,
} from './money'

/** Intl puts non-breaking spaces in; tests read plainer with ordinary ones. */
const plain = (text: string) => text.replace(/[  ]/g, ' ')

describe('parseMoneyInput', () => {
  it('reads every way people type rands, exactly', () => {
    const cases: [string, number][] = [
      ['19.99', 1999],
      ['19,99', 1999],
      ['1 234,56', 123456],
      ['1 234,56', 123456],
      ['1,234.56', 123456],
      ['1.234,56', 123456],
      ['1234', 123400],
      ['0,5', 50],
      [',5', 50],
      ['5,', 500],
      ['R 1 234,56', 123456],
      ['R40', 4000],
      ['ZAR 250', 25000],
      ['1,234,567', 123456700],
      ['1.234.567,89', 123456789],
      ['0.29', 29],
      ['007', 700],
      ['  250  ', 25000],
    ]
    for (const [text, cents] of cases) {
      assert.deepEqual(parseMoneyInput(text), { cents }, text)
    }
  })

  it('never goes through floating point', () => {
    // 0.29 * 100 is 28.999999999999996 and 1.15 * 100 is 114.99999999999999.
    assert.equal(parseMoneyInput('0,29').cents, 29)
    assert.equal(parseMoneyInput('1.15').cents, 115)
    assert.equal(parseMoneyInput('4.35').cents, 435)
    assert.equal(parseMoneyInput('99999999.99').cents, 9_999_999_999)
  })

  it('rejects what is not an amount, with a calm reason', () => {
    const rejects: [string, RegExp][] = [
      ['', /Enter an amount/],
      ['   ', /Enter an amount/],
      ['R', /Enter an amount/],
      ['ten', /numbers only/i],
      ['12a', /numbers only/i],
      ['-5', /minus/],
      ['−5', /minus/],
      ['(50)', /minus/],
      ['12.345', /two decimals/],
      ['1,234', /two decimals/],
      ['1.005', /two decimals/],
      ['1,2,3', /commas and points/],
      ['12,34.56', /commas and points/],
      ['1,234,56', /commas and points/],
      ['0', /above R 0/],
      ['0,00', /above R 0/],
      ['100000000,01', /R 100 000 000 or less/],
      ['99999999999999999', /or less/],
      ['.', /numbers only/i],
    ]
    for (const [text, message] of rejects) {
      const read = parseMoneyInput(text)
      assert.equal(read.cents, null, text)
      assert.match(plain(read.error ?? ''), message, text)
    }
  })

  it('takes options for optional, zero and smaller limits', () => {
    assert.deepEqual(parseMoneyInput('', { required: false }), { cents: null })
    assert.deepEqual(parseMoneyInput('0', { allowZero: true }), { cents: 0 })
    assert.equal(parseMoneyInput('100000000').cents, 10_000_000_000)
    const capped = parseMoneyInput('501', { max: 50_000 })
    assert.equal(capped.cents, null)
    assert.match(plain(capped.error ?? ''), /Keep it to R 500 or less/)
  })

  it('keeps parseRandsToCents for older callers', () => {
    assert.equal(parseRandsToCents('250'), 25000)
    assert.equal(parseRandsToCents('99,95'), 9995)
    assert.equal(parseRandsToCents('1 250.5'), 125050)
    assert.equal(parseRandsToCents('R 40'), 4000)
    assert.equal(parseRandsToCents(''), null)
    assert.equal(parseRandsToCents('12.345'), null)
    assert.equal(parseRandsToCents('-5'), null)
    assert.equal(parseRandsToCents('ten'), null)
  })
})

describe('sanitizeMoneyTyping', () => {
  /** Types text one key at a time at the end of the field. */
  const type = (keys: string, start = '') => [...keys].reduce((text, key) => sanitizeMoneyTyping(text + key, text), start)

  it('lets digits and one decimal mark through', () => {
    assert.equal(type('1234,5'), '1234,5')
    assert.equal(type('19.99'), '19.99')
    assert.equal(type(',5'), ',5')
  })

  it('drops letters, signs, a second mark and a third decimal', () => {
    assert.equal(type('abc'), '')
    assert.equal(type('-'), '')
    assert.equal(type('-12'), '12')
    assert.equal(type('1,2,3'), '1,23')
    assert.equal(type('12.345'), '12.34')
    assert.equal(type('12.3.4'), '12.34')
    assert.equal(type('1e5'), '15')
    assert.equal(type('+7'), '7')
  })

  it('reads a formatted amount pasted into an empty field whole', () => {
    assert.equal(sanitizeMoneyTyping('R 1 234,56', ''), '1 234,56')
    assert.equal(sanitizeMoneyTyping('1,234.56', ''), '1 234,56')
    assert.equal(sanitizeMoneyTyping('1.234,56', ''), '1 234,56')
    assert.equal(sanitizeMoneyTyping('R 1 234', ''), '1 234')
    assert.equal(sanitizeMoneyTyping('abc', ''), '')
    assert.equal(sanitizeMoneyTyping('12.345', ''), '12.34')
  })

  it('only removes what was filtered, so the caret stays sensible', () => {
    // "12|34" with "a" typed at the caret: the a goes, the caret stays after 2.
    assert.deepEqual(sanitizeMoneyEdit('12a34', '1234', 3), { text: '1234', caret: 2, filtered: true })
    // A digit typed mid-way is kept and the caret moves past it.
    assert.deepEqual(sanitizeMoneyEdit('15234', '1234', 2), { text: '15234', caret: 2, filtered: false })
    // A mark typed where three digits would follow it is left out.
    assert.deepEqual(sanitizeMoneyEdit('1,234', '1234', 2), { text: '1234', caret: 1, filtered: true })
    // A mark that leaves two decimals is fine.
    assert.deepEqual(sanitizeMoneyEdit('12,34', '1234', 3), { text: '12,34', caret: 3, filtered: false })
    // Pasting "x9y" in the middle keeps the 9 only.
    assert.deepEqual(sanitizeMoneyEdit('1x9y2', '12', 4), { text: '192', caret: 2, filtered: true })
    assert.deepEqual(sanitizeMoneyEdit('1 34,50', '1 234,50', 2), { text: '1 34,50', caret: 2, filtered: false })
  })

  it('keeps cents to two digits even when typing before existing decimals', () => {
    // "12,5|" → typing "67" gives "12,56" and drops the 7.
    assert.equal(sanitizeMoneyTyping('12,567', '12,5'), '12,56')
    // "12,|50" → typing 9 would make three decimals.
    assert.equal(sanitizeMoneyTyping('12,950', '12,50'), '12,50')
  })
})

describe('tidyMoneyInput and formatMoneyInput', () => {
  it('groups thousands and shows cents when the field is left', () => {
    assert.equal(tidyMoneyInput('1234,5'), '1 234,50')
    assert.equal(tidyMoneyInput('1234567.8'), '1 234 567,80')
    assert.equal(tidyMoneyInput('250'), '250,00')
    assert.equal(tidyMoneyInput('0,5'), '0,50')
    assert.equal(tidyMoneyInput(''), '')
    assert.equal(tidyMoneyInput('12.345'), '12.345')
  })
  it('turns cents back into field text', () => {
    assert.equal(formatMoneyInput(123450), '1 234,50')
    assert.equal(formatMoneyInput(5), '0,05')
    assert.equal(formatMoneyInput(300000), '3 000,00')
  })
})

describe('rounding', () => {
  it('rounds computed money half away from zero', () => {
    assert.equal(roundCents(2.5), 3)
    assert.equal(roundCents(-2.5), -3)
    assert.equal(roundCents(2.4999), 2)
    assert.equal(roundCents(-2.4999), -2)
    assert.equal(roundCents(1234.4999999999998), 1235) // binary noise for 1234.5
    assert.equal(roundCents(10 / 3), 3)
  })
  it('never leaves −0', () => {
    assert.ok(Object.is(roundCents(-0.4), 0))
    assert.ok(Object.is(roundCents(-0), 0))
    assert.ok(Object.is(roundDownCents(-0), 0))
    assert.ok(Object.is(roundToRand(-49), 0))
  })
  it('rounds allowances down so they never overspend', () => {
    assert.equal(roundDownCents(1000 / 3), 333)
    assert.equal(roundDownCents(29_999, 100), 29_900)
    assert.equal(roundDownCents(3333.9999999999995), 3334) // noise, not a real fraction
  })
  it('rounds what someone must put aside up, so it never falls short', () => {
    assert.equal(roundUpCents(1000 / 3), 334)
    assert.equal(roundUpCents(123_401, 100), 123_500)
    assert.equal(roundUpCents(123_400, 100), 123_400)
    assert.equal(roundUpCents(120_001, 10_000), 130_000)
    assert.equal(roundUpCents(1200.0000000000002), 1200) // noise, not a real fraction
    assert.ok(Object.is(roundUpCents(-0.4), 0))
    assert.equal(roundUpCents(Number.NaN), 0)
  })
  it('rounds to whole rands half away from zero', () => {
    assert.equal(roundToRand(250), 300)
    assert.equal(roundToRand(-250), -300)
    assert.equal(roundToRand(249), 200)
    assert.equal(roundToRand(123_450), 123_500)
  })
})

describe('formatting', () => {
  it('shows cents the en-ZA way, with a true minus before the currency', () => {
    assert.equal(plain(formatMoney(123456)), 'R 1 234,56')
    assert.equal(plain(formatMoney(-72082)), `${MINUS}R 720,82`)
    assert.equal(plain(formatMoney(0)), 'R 0,00')
    assert.equal(plain(formatMoney(-0)), 'R 0,00')
    assert.equal(plain(formatMoney(-0.4)), 'R 0,00')
    assert.equal(plain(formatMoney(1234.5)), 'R 12,35')
    assert.equal(plain(formatMoney(-1234.5)), `${MINUS}R 12,35`)
  })
  it('takes the currency sign from the locale, the same one the amounts show', () => {
    assert.equal(CURRENCY_SIGN, 'R')
    assert.ok(formatMoney(100).startsWith(CURRENCY_SIGN))
  })
  it('uses non-breaking spaces so an amount never wraps', () => {
    assert.ok(!formatMoney(123456).includes(' '))
    assert.ok(!formatMoneyWhole(123456).includes(' '))
  })
  it('shows whole rands rounded half away from zero, never truncated', () => {
    assert.equal(plain(formatMoneyWhole(123450)), 'R 1 235')
    assert.equal(plain(formatMoneyWhole(-250)), `${MINUS}R 3`)
    assert.equal(plain(formatMoneyWhole(250)), 'R 3')
    assert.equal(plain(formatMoneyWhole(-49)), 'R 0')
    assert.equal(plain(formatMoneyWhole(99)), 'R 1')
  })
  it('shows cents only where whole rands would read R 0 for a real amount', () => {
    assert.equal(plain(formatMoneyWholeOrCents(30)), 'R 0,30')
    assert.equal(plain(formatMoneyWholeOrCents(-30)), `${MINUS}R 0,30`)
    assert.equal(plain(formatMoneyWholeOrCents(50)), 'R 1')
    assert.equal(plain(formatMoneyWholeOrCents(123_450)), 'R 1 235')
    assert.equal(plain(formatMoneyWholeOrCents(0)), 'R 0')
    assert.equal(plain(formatMoneyWholeOrCents(-0.2)), 'R 0')
  })
  it('signs money in and out', () => {
    assert.equal(plain(formatSignedMoney(3_850_000)), '+R 38 500,00')
    assert.equal(plain(formatSignedMoney(-12000)), `${MINUS}R 120,00`)
    assert.equal(plain(formatSignedMoney(0)), 'R 0,00')
    assert.equal(plain(formatSignedMoney(-0.2)), 'R 0,00')
    assert.equal(plain(formatSignedMoneyWhole(-72082)), `${MINUS}R 721`)
    assert.equal(plain(formatSignedMoneyWhole(40)), 'R 0')
  })
  it('keeps compact labels signed the same way', () => {
    assert.equal(plain(formatMoneyCompact(1_290_000)), 'R 12,9K')
    assert.equal(plain(formatMoneyCompact(-1_290_000)), `${MINUS}R 12,9K`)
    assert.equal(plain(formatMoneyCompact(-20)), 'R 0')
  })
  it('drops a trailing ,0 from compact labels on every engine', () => {
    assert.equal(plain(formatMoneyCompact(1_300_000)), 'R 13K')
    assert.equal(plain(formatMoneyCompact(0)), 'R 0')
    assert.equal(plain(formatMoneyCompact(50_000)), 'R 500')
    assert.equal(plain(formatMoneyCompact(125_000_000)), 'R 1,3M')
  })
})
