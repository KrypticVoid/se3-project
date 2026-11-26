import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  merchantFromDescription,
  parseCsvStatement,
  parseOfxStatement,
  parseStatementAmount,
  parseStatementDate,
} from './statement'

describe('parseStatementDate', () => {
  it('reads the formats banks export', () => {
    assert.equal(parseStatementDate('2026-11-05'), '2026-11-05')
    assert.equal(parseStatementDate('05/11/2026'), '2026-11-05') // day first
    assert.equal(parseStatementDate('2026/11/05'), '2026-11-05')
    assert.equal(parseStatementDate('5 Nov 2026'), '2026-11-05')
    assert.equal(parseStatementDate('5 Sept 2026'), '2026-09-05')
    assert.equal(parseStatementDate('20261105120000[+2:SAST]'), '2026-11-05')
  })
  it('rejects impossible or unknown dates', () => {
    assert.equal(parseStatementDate('31/02/2026'), null)
    assert.equal(parseStatementDate('Opening balance'), null)
    assert.equal(parseStatementDate(''), null)
  })
})

describe('parseStatementAmount', () => {
  it('handles signs, separators and Dr/Cr markers', () => {
    assert.equal(parseStatementAmount('-1234.56'), -123456)
    assert.equal(parseStatementAmount('1 234,56'), 123456)
    assert.equal(parseStatementAmount('R1,234.56'), 123456)
    assert.equal(parseStatementAmount('(250.00)'), -25000)
    assert.equal(parseStatementAmount('250.00 Dr'), -25000)
    assert.equal(parseStatementAmount('250.00 CR'), 25000)
    assert.equal(parseStatementAmount('12'), 1200)
    assert.equal(parseStatementAmount('12.5'), 1250)
  })
  it('returns null for text', () => {
    assert.equal(parseStatementAmount('abc'), null)
    assert.equal(parseStatementAmount(''), null)
  })
})

describe('parseCsvStatement', () => {
  it('skips the preamble, honours quotes and ignores balance lines', () => {
    const csv = [
      'Account,Capitec Savings,1234567890',
      '',
      'Date,Description,Amount,Balance',
      '2026-10-01,Opening balance,,8450.00',
      '2026-10-02,POS PURCHASE SHOPRITE,-412.35,8037.65',
      '2026-10-15,"MR D FOOD, ORDER 5531",-214.00,5914.35',
      '2026-10-25,SALARY ACME,18500.00,24215.35',
    ].join('\n')
    const { rows } = parseCsvStatement(csv)
    assert.deepEqual(rows, [
      { date: '2026-10-02', description: 'POS PURCHASE SHOPRITE', amount: -41235 },
      { date: '2026-10-15', description: 'MR D FOOD, ORDER 5531', amount: -21400 },
      { date: '2026-10-25', description: 'SALARY ACME', amount: 1850000 },
    ])
  })
  it('reads separate debit and credit columns with a semicolon delimiter', () => {
    const csv = 'Posting Date;Details;Debit;Credit\n05/10/2026;Engen;850,00;\n06/10/2026;Refund;;99,90\n'
    assert.deepEqual(parseCsvStatement(csv).rows, [
      { date: '2026-10-05', description: 'Engen', amount: -85000 },
      { date: '2026-10-06', description: 'Refund', amount: 9990 },
    ])
  })
  it('explains when there is no usable header', () => {
    const result = parseCsvStatement('just,some,text\n1,2,3')
    assert.equal(result.rows.length, 0)
    assert.match(result.warnings[0] ?? '', /header/)
  })
})

describe('parseOfxStatement', () => {
  it('reads every STMTTRN block', () => {
    const ofx = `<OFX><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-199.00<NAME>NETFLIX.COM</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261125120000<TRNAMT>18500.00<MEMO>Salary</STMTTRN>
</BANKTRANLIST></OFX>`
    assert.deepEqual(parseOfxStatement(ofx).rows, [
      { date: '2026-11-03', description: 'NETFLIX.COM', amount: -19900 },
      { date: '2026-11-25', description: 'Salary', amount: 1850000 },
    ])
  })
})

describe('merchantFromDescription', () => {
  it('strips bank noise', () => {
    assert.equal(merchantFromDescription('POS PURCHASE SHOPRITE 123456'), 'SHOPRITE')
    assert.equal(merchantFromDescription('DEBIT ORDER VIRGIN ACTIVE'), 'VIRGIN ACTIVE')
  })
})
