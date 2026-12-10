import type { IsoDate } from '~/lib/dates'
import * as messages from '~/paraglide/messages.js'
import { bankName } from './accounts'
import type { Account, HiddenTransaction, Statement, Transaction } from './schema'

// Own transactions leave `manual`; bank ones return every sync, so they go into `hidden` instead.

/** So Undo can put it back exactly. */
export type RemovedOwn = {
  /** The rows as they were stored: source, statement and goal kept. */
  rows: Transaction[]
  /** The statement records as they were (recounted, or gone with their last row). */
  statements: Statement[]
}

export type RemovedStatement = { statement: Statement; rows: Transaction[] }

/** The schema's limit. */
export const MAX_HIDDEN = 5000

const isBank = (transaction: Pick<Transaction, 'source'>) => (transaction.source ?? 'bank') === 'bank'

export function statementCounts(own: Pick<Transaction, 'statementId'>[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const transaction of own) if (transaction.statementId) counts.set(transaction.statementId, (counts.get(transaction.statementId) ?? 0) + 1)
  return counts
}

/** Touched statements are recounted, and one left empty goes, so Accounts never shows a stale count. */
export function withoutOwn(manual: Transaction[], statements: Statement[], ids: readonly string[]) {
  const drop = new Set(ids)
  const rows = manual.filter((transaction) => drop.has(transaction.id))
  const kept = manual.filter((transaction) => !drop.has(transaction.id))
  const touched = new Set(rows.flatMap((transaction) => (transaction.statementId ? [transaction.statementId] : [])))
  const counts = statementCounts(kept)
  const next = statements.flatMap((statement) => {
    if (!touched.has(statement.id)) return [statement]
    const left = counts.get(statement.id) ?? 0
    return left > 0 ? [{ ...statement, imported: left }] : []
  })
  const removed: RemovedOwn = { rows, statements: statements.filter((statement) => touched.has(statement.id)) }
  return { manual: kept, statements: next, removed }
}

/** Undo for withoutOwn: rows exactly as they were, statements recounted. Safe to run twice. */
export function withOwnRestored(manual: Transaction[], statements: Statement[], removed: RemovedOwn) {
  const rowIds = new Set(removed.rows.map((transaction) => transaction.id))
  const nextManual = [...manual.filter((transaction) => !rowIds.has(transaction.id)), ...removed.rows]
  const restored = new Set(removed.statements.map((statement) => statement.id))
  const counts = statementCounts(nextManual)
  const nextStatements = [...statements.filter((statement) => !restored.has(statement.id)), ...removed.statements].map((statement) =>
    restored.has(statement.id) ? { ...statement, imported: counts.get(statement.id) ?? 0 } : statement,
  )
  return { manual: nextManual, statements: nextStatements }
}

/** The customer's own transactions are never filtered here. */
export function visibleBank<T extends Pick<Transaction, 'id' | 'source'>>(transactions: T[], hidden: Pick<HiddenTransaction, 'id'>[]): T[] {
  if (!hidden.length) return transactions
  const ids = new Set(hidden.map((hiddenEntry) => hiddenEntry.id))
  return transactions.filter((transaction) => !isBank(transaction) || !ids.has(transaction.id))
}

/** Drops what predates the bank's history (it can't come back) and keeps at most the newest `most`. */
export function pruneHidden(hidden: HiddenTransaction[], since: IsoDate, most = MAX_HIDDEN): HiddenTransaction[] {
  const current = hidden.filter((entry) => entry.date >= since)
  return current.length > most ? current.slice(-most) : current
}

/** A repeat replaces the earlier entry; the list is then pruned. */
export function withHidden(
  hidden: HiddenTransaction[],
  rows: Pick<Transaction, 'id' | 'accountId' | 'date'>[],
  hiddenAt: string,
  since: IsoDate,
): HiddenTransaction[] {
  const ids = new Set(rows.map((row) => row.id))
  const added = rows.map((row) => ({ id: row.id, accountId: row.accountId, date: row.date, hiddenAt }))
  return pruneHidden([...hidden.filter((entry) => !ids.has(entry.id)), ...added], since)
}

export const withoutHidden = (hidden: HiddenTransaction[], ids: readonly string[]) => {
  const drop = new Set(ids)
  return hidden.filter((entry) => !drop.has(entry.id))
}

/** For accounts that stopped syncing, so a later reconnect brings everything back. */
export const withoutHiddenFor = (hidden: HiddenTransaction[], accountIds: readonly string[]) => {
  const drop = new Set(accountIds)
  return hidden.filter((entry) => !drop.has(entry.accountId))
}

export type TransactionSource =
  | { kind: 'manual'; label: string }
  | { kind: 'statement'; label: string; statement: Statement | null }
  // `bank` is null when the account is gone, so the bank isn't known.
  | { kind: 'bank'; label: string; bank: string | null; account: Account | null }

/** "Added by you", "Imported from march.csv" or "From ORORA Bank · Everyday cheque ·· 2411". */
export function describeSource(
  transaction: Pick<Transaction, 'source' | 'statementId' | 'accountId'>,
  accounts: Account[],
  statements: Statement[],
): TransactionSource {
  if (transaction.source === 'manual') return { kind: 'manual', label: messages.transactions_source_manual() }
  if (transaction.source === 'statement') {
    const statement = statements.find((candidate) => candidate.id === transaction.statementId) ?? null
    const label = statement ? messages.transactions_source_statement({ fileName: statement.fileName }) : messages.transactions_source_statement_unknown()
    return { kind: 'statement', label, statement }
  }
  const account = accounts.find((candidate) => candidate.id === transaction.accountId) ?? null
  if (!account) return { kind: 'bank', label: messages.transactions_source_bank_unknown(), bank: null, account: null }
  const bank = bankName(account.institution)
  return { kind: 'bank', label: messages.transactions_source_bank({ bank, account: `${account.name} ·· ${account.mask}` }), bank, account }
}
