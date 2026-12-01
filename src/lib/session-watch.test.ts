import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { backoffDelay, parseSse, reasonFrom } from './session-watch'

describe('parseSse', () => {
  it('reads whole events and keeps an unfinished one for the next chunk', () => {
    const first = parseSse('retry: 5000\nevent: ready\ndata: {}\n\nevent: ended\ndata: {"rea')
    assert.deepEqual(first.events, [{ event: 'ready', data: '{}' }])
    assert.equal(first.rest, 'event: ended\ndata: {"rea')
    const second = parseSse(first.rest + 'son":"password_changed"}\n\n')
    assert.deepEqual(second.events, [{ event: 'ended', data: '{"reason":"password_changed"}' }])
    assert.equal(second.rest, '')
  })

  it('skips comments (the server’s pings), and events without data', () => {
    const { events, rest } = parseSse(': ping\n\n: ping\n\nevent: lonely\n\ndata: plain\n\n')
    assert.deepEqual(events, [{ event: 'message', data: 'plain' }])
    assert.equal(rest, '')
  })

  it('takes CRLF and CR line breaks, even split between chunks', () => {
    assert.deepEqual(parseSse('event: ready\r\ndata: {}\r\n\r\n').events, [{ event: 'ready', data: '{}' }])
    // A lone \r might be half of a \r\n, so a CR-only event completes once anything follows it.
    assert.deepEqual(parseSse('event: ready\rdata: {}\r\r: ping\r').events, [{ event: 'ready', data: '{}' }])
    const split = parseSse('event: ready\r\ndata: {}\r')
    assert.deepEqual(split.events, [])
    assert.deepEqual(parseSse(split.rest + '\n\r\n').events, [{ event: 'ready', data: '{}' }], 'a \\r\\n split in two is one line break')
  })

  it('joins several data lines, and reads fields without a space or a value', () => {
    assert.deepEqual(parseSse('event:note\ndata:one\ndata: two\ndata\n\n').events, [{ event: 'note', data: 'one\ntwo\n' }])
  })
})

describe('reasonFrom', () => {
  it('reads a known reason, and anything else as a plain ending', () => {
    assert.equal(reasonFrom('{"reason":"signed_out_elsewhere"}'), 'signed_out_elsewhere')
    assert.equal(reasonFrom('{"reason":"something_new"}'), 'expired')
    assert.equal(reasonFrom('not json'), 'expired')
    assert.equal(reasonFrom('null'), 'expired')
  })
})

describe('backoffDelay', () => {
  it('doubles from one second to a 30 second ceiling, within 30% either way', () => {
    const bases = [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000]
    bases.forEach((base, attempt) => {
      assert.equal(backoffDelay(attempt, () => 0), Math.round(base * 0.7), `attempt ${attempt}, low`)
      assert.equal(backoffDelay(attempt, () => 0.5), base, `attempt ${attempt}, middle`)
      assert.equal(backoffDelay(attempt, () => 0.999_999), Math.round(base * 1.3), `attempt ${attempt}, high`)
    })
    assert.equal(backoffDelay(500, () => 0.5), 30_000, 'huge attempt counts stay capped')
    assert.equal(backoffDelay(-1, () => 0.5), 1000)
  })
})
