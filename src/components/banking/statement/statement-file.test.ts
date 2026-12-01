import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { statementFileProblem } from './statement-file'

const MB = 1024 * 1024

describe('statementFileProblem', () => {
  it('takes CSV, OFX, QFX and PDF statements up to 5 MB', () => {
    for (const name of ['june.csv', 'June.OFX', 'a.qfx', 'statement.pdf']) assert.equal(statementFileProblem({ name, size: 2048 }), null)
    assert.equal(statementFileProblem({ name: 'big.csv', size: 5 * MB }), null)
  })
  it('names the file and says what to do instead', () => {
    assert.equal(
      statementFileProblem({ name: 'photo.jpg', size: 10 }),
      '“photo.jpg” isn’t a statement file ORORA can read. Choose a CSV, OFX/QFX or PDF.',
    )
    assert.match(statementFileProblem({ name: 'empty.csv', size: 0 }) ?? '', /is empty/)
    assert.equal(
      statementFileProblem({ name: 'year.pdf', size: 5 * MB + 1 }),
      '“year.pdf” is 5,1 MB, and statements can be up to 5 MB. Try a shorter date range.',
    )
    assert.match(statementFileProblem({ name: 'x'.repeat(80) + '.exe', size: 1 }) ?? '', /^“x{45}…”/)
  })
})
