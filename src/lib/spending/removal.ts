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

const isBank = (t: Pick<Transaction, 'source'>) => (t.source ?? 'bank') === 'bank'

export function statementCounts(own: Pick<Transaction, 'statementId'>[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const t of own) if (t.statementId) counts.set(t.statementId, (counts.get(t.statementId) ?? 0) + 1)
  return counts
}

/** Touched statements are recounted, and one left empty goes, so Accounts never shows a stale count. */
export function withoutOwn(manual: Transaction[], statements: Statement[], ids: readonly string[]) {
  const drop = new Set(ids)
  const rows = manual.filter((t) => drop.has(t.id))
  const kept = manual.filter((t) => !drop.has(t.id))
  const touched = new Set(rows.flatMap((t) => (t.statementId ? [t.statementId] : [])))
  const counts = statementCounts(kept)
  const next = statements.flatMap((s) => {
    if (!touched.has(s.id)) return [s]
    const left = counts.get(s.id) ?? 0
    return left > 0 ? [{ ...s, imported: left }] : []
  })
  const removed: RemovedOwn = { rows, statements: statements.filter((s) => touched.has(s.id)) }
  return { manual: kept, statements: next, removed }
}

/** Undo for withoutOwn: rows exactly as they were, statements recounted. Safe to run twice. */
export function withOwnRestored(manual: Transaction[], statements: Statement[], removed: RemovedOwn) {
  const rowIds = new Set(removed.rows.map((t) => t.id))
  const nextManual = [...manual.filter((t) => !rowIds.has(t.id)), ...removed.rows]
  const restored = new Set(removed.statements.map((s) => s.id))
  const counts = statementCounts(nextManual)
  const nextStatements = [...statements.filter((s) => !restored.has(s.id)), ...removed.statements].map((s) =>
    restored.has(s.id) ? { ...s, imported: counts.get(s.id) ?? 0 } : s,
  )
  return { manual: nextManual, statements: nextStatements }
}

/** The customer's own transactions are never filtered here. */
export function visibleBank<T extends Pick<Transaction, 'id' | 'source'>>(transactions: T[], hidden: Pick<HiddenTransaction, 'id'>[]): T[] {
  if (!hidden.length) return transactions
  const ids = new Set(hidden.map((h) => h.id))
  return transactions.filter((t) => !isBank(t) || !ids.has(t.id))
}

/** Drops what predates the bank's history (it can't come back) and keeps at most the newest `most`. */
export function pruneHidden(hidden: HiddenTransaction[], since: IsoDate, most = MAX_HIDDEN): HiddenTransaction[] {
  const current = hidden.filter((h) => h.date >= since)
  return current.length > most ? current.slice(-most) : current
}

/** A repeat replaces the earlier entry; the list is then pruned. */
export function withHidden(
  hidden: HiddenTransaction[],
  rows: Pick<Transaction, 'id' | 'accountId' | 'date'>[],
  hiddenAt: string,
  since: IsoDate,
): HiddenTransaction[] {
  const ids = new Set(rows.map((r) => r.id))
  const added = rows.map((r) => ({ id: r.id, accountId: r.accountId, date: r.date, hiddenAt }))
  return pruneHidden([...hidden.filter((h) => !ids.has(h.id)), ...added], since)
}

export const withoutHidden = (hidden: HiddenTransaction[], ids: readonly string[]) => {
  const drop = new Set(ids)
  return hidden.filter((h) => !drop.has(h.id))
}

/** For accounts that stopped syncing, so a later reconnect brings everything back. */
export const withoutHiddenFor = (hidden: HiddenTransaction[], accountIds: readonly string[]) => {
  const drop = new Set(accountIds)
  return hidden.filter((h) => !drop.has(h.accountId))
}

export type TransactionSource =
  | { kind: 'manual'; label: string }
  | { kind: 'statement'; label: string; statement: Statement | null }
  // `bank` is null when the account is gone, so the bank isn't known.
  | { kind: 'bank'; label: string; bank: string | null; account: Account | null }

/** "Added by you", "Imported from march.csv" or "From ORORA Bank · Everyday cheque ·· 2411". */
export function describeSource(
  t: Pick<Transaction, 'source' | 'statementId' | 'accountId'>,
  accounts: Account[],
  statements: Statement[],
): TransactionSource {
  if (t.source === 'manual') return { kind: 'manual', label: messages.transactions_source_manual() }
  if (t.source === 'statement') {
    const statement = statements.find((s) => s.id === t.statementId) ?? null
    const label = statement ? messages.transactions_source_statement({ fileName: statement.fileName }) : messages.transactions_source_statement_unknown()
    return { kind: 'statement', label, statement }
  }
  const account = accounts.find((a) => a.id === t.accountId) ?? null
  if (!account) return { kind: 'bank', label: messages.transactions_source_bank_unknown(), bank: null, account: null }
  const bank = bankName(account.institution)
  return { kind: 'bank', label: messages.transactions_source_bank({ bank, account: `${account.name} ·· ${account.mask}` }), bank, account }
}
