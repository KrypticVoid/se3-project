import type { IsoDate } from '~/lib/dates'
import { bankName } from './accounts'
import type { Account, HiddenTransaction, Statement, Transaction } from './schema'

// Removing transactions, as pure functions over the sealed lists so every rule
// is unit tested. The client (./client.ts) runs them inside editSettings.
//
// Two kinds of removal, because two kinds of transaction:
// - The customer's own (added by hand, or imported from a statement) live in
//   their sealed `manual` list, so they're simply taken out of it, and put
//   back as they were on Undo.
// - Bank transactions come back with every sync (the bank still has them), so
//   removing one adds it to the sealed `hidden` list instead, which keeps it
//   out of every view until the customer brings it back, stops syncing its
//   account, or removes the bank.

/** What a removal of the customer's own transactions took away, so Undo can put it back exactly. */
export type RemovedOwn = {
  /** The rows as they were stored: source, statement and goal kept. */
  rows: Transaction[]
  /** The statement records as they were before (their counts changed, or they went with their last row). */
  statements: Statement[]
}

/** A whole statement and its rows, as removed. */
export type RemovedStatement = { statement: Statement; rows: Transaction[] }

/** Most removed bank transactions kept: the schema's limit. */
export const MOST_HIDDEN = 5000

const isBank = (t: Pick<Transaction, 'source'>) => (t.source ?? 'bank') === 'bank'

/** How many rows each statement still has among the customer's own transactions. */
export function statementCounts(own: Pick<Transaction, 'statementId'>[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const t of own) if (t.statementId) counts.set(t.statementId, (counts.get(t.statementId) ?? 0) + 1)
  return counts
}

/**
 * Take some of the customer's own transactions out. Every statement they came
 * from is recounted from the rows it has left, and one left with none goes
 * too, so Accounts never lists an empty statement or a stale count.
 */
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

/**
 * Put back what withoutOwn took (Undo): the rows exactly as they were, and
 * their statements, recounted. Running it twice changes nothing more.
 */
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

/** Bank transactions minus the ones the customer removed. Their own transactions are never filtered here. */
export function visibleBank<T extends Pick<Transaction, 'id' | 'source'>>(transactions: T[], hidden: Pick<HiddenTransaction, 'id'>[]): T[] {
  if (!hidden.length) return transactions
  const ids = new Set(hidden.map((h) => h.id))
  return transactions.filter((t) => !isBank(t) || !ids.has(t.id))
}

/**
 * Keep the list to what can still matter: nothing dated before the history the
 * bank serves (it can't come back), and at most the newest `most` removals.
 */
export function pruneHidden(hidden: HiddenTransaction[], since: IsoDate, most = MOST_HIDDEN): HiddenTransaction[] {
  const current = hidden.filter((h) => h.date >= since)
  return current.length > most ? current.slice(-most) : current
}

/** Add bank transactions to the removed list (a repeat replaces the earlier entry), then prune it. */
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

/** Bring bank transactions back by id. */
export const withoutHidden = (hidden: HiddenTransaction[], ids: readonly string[]) => {
  const drop = new Set(ids)
  return hidden.filter((h) => !drop.has(h.id))
}

/** Forget every removal on these accounts: they stopped syncing, so a later reconnect brings everything back. */
export const withoutHiddenFor = (hidden: HiddenTransaction[], accountIds: readonly string[]) => {
  const drop = new Set(accountIds)
  return hidden.filter((h) => !drop.has(h.accountId))
}

/** Where a transaction came from, as the detail sheet and its confirmation tell it. */
export type TransactionSource =
  | { kind: 'manual'; label: string }
  | { kind: 'statement'; label: string; statement: Statement | null }
  | { kind: 'bank'; label: string; bank: string; account: Account | null }

/**
 * "Added by you", "Imported from march.csv" or "From ORORA Bank · Everyday
 * cheque ··2411". A statement or account that's gone still reads sensibly.
 */
export function describeSource(
  t: Pick<Transaction, 'source' | 'statementId' | 'accountId'>,
  accounts: Account[],
  statements: Statement[],
): TransactionSource {
  if (t.source === 'manual') return { kind: 'manual', label: 'Added by you' }
  if (t.source === 'statement') {
    const statement = statements.find((s) => s.id === t.statementId) ?? null
    return { kind: 'statement', label: statement ? `Imported from ${statement.fileName}` : 'Imported from a statement', statement }
  }
  const account = accounts.find((a) => a.id === t.accountId) ?? null
  if (!account) return { kind: 'bank', label: 'From your bank', bank: 'your bank', account: null }
  const bank = bankName(account.institution)
  return { kind: 'bank', label: `From ${bank} · ${account.name} ··${account.mask}`, bank, account }
}
