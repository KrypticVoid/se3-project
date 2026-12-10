import { toIso } from '~/lib/dates'
import * as messages from '~/paraglide/messages.js'

export type StatementRow = { date: string; description: string; amount: number }
export type ParseResult = { rows: StatementRow[]; warnings: string[] }

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
}

/** Dates as banks write them: 2026-11-05, 05/11/2026, 2026/11/05, 05-11-2026, 5 Nov 2026, 20261105. */
export function parseStatementDate(raw: string): string | null {
  const text = raw.trim().replace(/^"|"$/g, '')
  let y: number
  let monthNumber: number
  let day: number
  let match: RegExpMatchArray | null
  if ((match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) {
    ;[y, monthNumber, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else if ((match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/))) {
    // Day first, as in South Africa and the UK.
    ;[day, monthNumber, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else if ((match = text.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})/))) {
    const name = (match[2] ?? '').toLowerCase()
    const month = MONTHS[name] ?? MONTHS[name.slice(0, 3)]
    if (!month) return null
    ;[day, monthNumber, y] = [Number(match[1]), month, Number(match[3])]
  } else if ((match = text.match(/^(\d{4})(\d{2})(\d{2})/))) {
    ;[y, monthNumber, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else {
    return null
  }
  const date = new Date(Date.UTC(y, monthNumber - 1, day))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== monthNumber - 1 || date.getUTCDate() !== day) return null
  return toIso(date)
}

/** Cents from "-1234.56", "1 234,56", "R1,234.56", "(250.00)" or "250.00 Dr"; null if not a number. */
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
    if (suffix[1]?.toLowerCase() === 'dr') sign = -sign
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
  const fraction = (decimal?.[1] ?? '').padEnd(2, '0')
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
    const character = line[i]
    if (quoted) {
      if (character === '"' && line[i + 1] === '"') {
        field += '"'
        i++
      } else if (character === '"') {
        quoted = false
      } else {
        field += character
      }
    } else if (character === '"') {
      quoted = true
    } else if (character === delimiter) {
      fields.push(field.trim())
      field = ''
    } else {
      field += character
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
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((line) => line.trim() !== '')
  const warnings: string[] = []
  if (!lines.length) return { rows: [], warnings: [messages.banking_statement_warning_empty()] }

  // Whichever splits the first line into the most cells.
  const first = lines[0] ?? ''
  const delimiter = [',', ';', '\t'].reduce((best, option) => (first.split(option).length > first.split(best).length ? option : best))
  // Banks often put a few lines of account details above the table.
  const headerIndex = lines.slice(0, 15).findIndex((line) => {
    const cells = splitCsvLine(line, delimiter)
    return cells.some((cell) => HEADERS.date.test(cell)) && cells.some((cell) => HEADERS.amount.test(cell) || HEADERS.debit.test(cell))
  })
  if (headerIndex === -1) {
    return { rows: [], warnings: [messages.banking_statement_warning_no_header()] }
  }

  const header = splitCsvLine(lines[headerIndex] ?? '', delimiter)
  const col = (pattern: RegExp) => header.findIndex((heading) => pattern.test(heading))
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
      if (skipped <= 3 && !/balance|total/i.test(line)) warnings.push(messages.banking_statement_warning_skipped_line({ line: headerIndex + i + 2 }))
      continue
    }
    rows.push({ date, description: description.slice(0, 120) || messages.banking_statement_unknown_description(), amount })
  }
  if (skipped > 3) warnings.push(messages.banking_statement_warning_skipped_total({ count: skipped }))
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
    const description = tag(block, 'NAME') || tag(block, 'MEMO') || messages.banking_statement_unknown_description()
    if (!date || amount === null || amount === 0) {
      warnings.push(messages.banking_statement_warning_skipped_transaction())
      continue
    }
    rows.push({ date, description: description.slice(0, 120), amount })
  }
  if (!blocks.length) warnings.push(messages.banking_statement_warning_no_ofx_transactions())
  return { rows, warnings: warnings.slice(0, 10) }
}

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
