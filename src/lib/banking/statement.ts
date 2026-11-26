import { toIso } from '~/lib/dates'

// Bank statement readers. CSV and OFX/QFX are parsed for real; they are the
// formats South African banks export. Pure functions, shared by the mock
// statement service and the tests.

export type StatementRow = { date: string; description: string; amount: number }
export type ParseResult = { rows: StatementRow[]; warnings: string[] }

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
}

/** Dates as banks write them: 2026-11-05, 05/11/2026, 2026/11/05, 05-11-2026, 5 Nov 2026, 20261105. */
export function parseStatementDate(raw: string): string | null {
  const text = raw.trim().replace(/^"|"$/g, '')
  let y: number
  let m: number
  let d: number
  let match: RegExpMatchArray | null
  if ((match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) {
    ;[y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else if ((match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/))) {
    // Day first, as in South Africa and the UK.
    ;[d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else if ((match = text.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})/))) {
    const name = match[2]!.toLowerCase()
    const month = MONTHS[name] ?? MONTHS[name.slice(0, 3)]
    if (!month) return null
    ;[d, m, y] = [Number(match[1]), month, Number(match[3])]
  } else if ((match = text.match(/^(\d{4})(\d{2})(\d{2})/))) {
    ;[y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else {
    return null
  }
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return toIso(date)
}

/**
 * Amounts as banks write them: "-1234.56", "1 234,56", "R1,234.56", "(250.00)",
 * "250.00 Dr", "250.00 CR". Returns cents, or null if it isn't a number.
 */
export function parseStatementAmount(raw: string): number | null {
  let text = raw.trim().replace(/^"|"$/g, '').replace(/ /g, ' ')
  if (!text) return null
  let sign = 1
  if (/^\(.*\)$/.test(text)) {
    sign = -1
    text = text.slice(1, -1)
  }
  const suffix = text.match(/\s*(dr|cr)\.?$/i)
  if (suffix) {
    if (suffix[1]!.toLowerCase() === 'dr') sign = -sign
    text = text.slice(0, suffix.index)
  }
  text = text.replace(/^R\s*/i, '').replace(/\s/g, '')
  if (text.startsWith('-')) {
    sign = -sign
    text = text.slice(1)
  } else if (text.startsWith('+')) {
    text = text.slice(1)
  }
  // Decide the decimal separator: the last of "," or "." followed by 1–2 digits at the end.
  const decimal = text.match(/[.,](\d{1,2})$/)
  let whole = decimal ? text.slice(0, decimal.index) : text
  const fraction = decimal ? decimal[1]!.padEnd(2, '0') : '00'
  whole = whole.replace(/[.,]/g, '')
  if (!/^\d+$/.test(whole)) return null
  return sign * (Number(whole) * 100 + Number(fraction))
}

/** Split one CSV line, honouring quotes ("a, b" stays one field; "" is a literal quote). */
function splitCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === delimiter) {
      fields.push(field.trim())
      field = ''
    } else {
      field += ch
    }
  }
  fields.push(field.trim())
  return fields
}

const HEADERS = {
  date: /^(transaction |posting |value )?date$|^datum$/i,
  description: /^(description|details|narrative|reference|transaction description|merchant|payee|memo)$/i,
  amount: /^(amount|value|transaction amount|amount \(zar\)|amount \(r\))$/i,
  debit: /^(debit|debits|money out|withdrawal|withdrawals|paid out)$/i,
  credit: /^(credit|credits|money in|deposit|deposits|paid in)$/i,
}

/** Read a CSV statement: finds the header row, then the date, description and amount columns. */
export function parseCsvStatement(text: string): ParseResult {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '')
  const warnings: string[] = []
  if (!lines.length) return { rows: [], warnings: ['The file is empty.'] }

  const delimiter = [',', ';', '\t'].sort((a, b) => lines[0]!.split(b).length - lines[0]!.split(a).length)[0]!
  // Banks often put a few lines of account details above the table.
  const headerIndex = lines.slice(0, 15).findIndex((line) => {
    const cells = splitCsvLine(line, delimiter)
    return cells.some((c) => HEADERS.date.test(c)) && cells.some((c) => HEADERS.amount.test(c) || HEADERS.debit.test(c))
  })
  if (headerIndex === -1) {
    return { rows: [], warnings: ['Couldn’t find a header row with a date and an amount column.'] }
  }

  const header = splitCsvLine(lines[headerIndex]!, delimiter)
  const col = (pattern: RegExp) => header.findIndex((h) => pattern.test(h))
  const dateCol = col(HEADERS.date)
  const descriptionCol = col(HEADERS.description)
  const amountCol = col(HEADERS.amount)
  const debitCol = col(HEADERS.debit)
  const creditCol = col(HEADERS.credit)

  const rows: StatementRow[] = []
  let skipped = 0
  for (const [i, line] of lines.slice(headerIndex + 1).entries()) {
    const cells = splitCsvLine(line, delimiter)
    const date = parseStatementDate(cells[dateCol] ?? '')
    let amount: number | null = null
    if (amountCol !== -1) {
      amount = parseStatementAmount(cells[amountCol] ?? '')
    } else {
      const debit = parseStatementAmount(cells[debitCol] ?? '')
      const credit = creditCol !== -1 ? parseStatementAmount(cells[creditCol] ?? '') : null
      if (debit) amount = -Math.abs(debit)
      else if (credit) amount = Math.abs(credit)
    }
    const description = (descriptionCol !== -1 ? cells[descriptionCol] : cells.find((_, j) => j !== dateCol && j !== amountCol)) ?? ''
    if (!date || amount === null || amount === 0) {
      // Opening/closing balance lines and totals have no usable date or amount.
      skipped += 1
      if (skipped <= 3 && !/balance|total/i.test(line)) warnings.push(`Skipped line ${headerIndex + i + 2}: no date or amount.`)
      continue
    }
    rows.push({ date, description: description.slice(0, 120) || 'Unknown', amount })
  }
  if (skipped > 3) warnings.push(`Skipped ${skipped} lines in total (balances, totals or blank values).`)
  return { rows, warnings }
}

/** Read an OFX/QFX statement: every <STMTTRN> block becomes a row. */
export function parseOfxStatement(text: string): ParseResult {
  const rows: StatementRow[] = []
  const warnings: string[] = []
  const blocks = text.match(/<STMTTRN>[\s\S]*?(<\/STMTTRN>|(?=<STMTTRN>)|(?=<\/BANKTRANLIST>))/gi) ?? []
  const tag = (block: string, name: string) => block.match(new RegExp(`<${name}>([^<\\r\\n]+)`, 'i'))?.[1]?.trim() ?? ''
  for (const block of blocks) {
    const date = parseStatementDate(tag(block, 'DTPOSTED'))
    const amount = parseStatementAmount(tag(block, 'TRNAMT'))
    const description = tag(block, 'NAME') || tag(block, 'MEMO') || 'Unknown'
    if (!date || amount === null || amount === 0) {
      warnings.push('Skipped a transaction with no date or amount.')
      continue
    }
    rows.push({ date, description: description.slice(0, 120), amount })
  }
  if (!blocks.length) warnings.push('No transactions found in this OFX file.')
  return { rows, warnings: warnings.slice(0, 10) }
}

/** Cleans a bank's description into something closer to a merchant name. */
export function merchantFromDescription(description: string): string {
  const cleaned = description
    .replace(/\b(pos|card|purchase|debit order|eft|pmt|payment|tap to pay|online)\b/gi, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/[*#]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  const name = cleaned || description.trim()
  return name.length > 40 ? `${name.slice(0, 39)}…` : name
}
