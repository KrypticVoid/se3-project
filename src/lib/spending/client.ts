import { apiRequest } from '~/lib/api'
import { monthKey, monthsBetween, todayIso } from '~/lib/dates'
import { vaultDb, type VaultMeta } from '~/lib/vault-db'
import {
  addManualTransaction,
  changeBudgets,
  changeGoals,
  changeOverride,
  exportTransactions,
  findDuplicates,
  getDashboard,
  importStatement as importStatementFn,
  removeManualTransaction,
  removeStatement as removeStatementFn,
  sealSync,
} from '~/server/spending.functions'
import type { SpendingCategory } from './categories'
import type { Dashboard } from './insights'
import { historyStart } from './periods'
import { transactionsResponseSchema, type Budget, type Goal, type Period, type Statement, type Transaction } from './schema'

// Browser-side orchestration. The flow, every time:
//
//   bank API (MSW) ──plaintext──▶ server: sealSync ──envelopes──▶ IndexedDB
//   IndexedDB ──envelopes──▶ server: getDashboard ──view model──▶ React (memory only)
//
// Plaintext transactions are never written to browser storage.

/** Re-pull from the bank when the copy on the device is older than this, or from another day. */
const STALE_AFTER_MS = 6 * 60 * 60 * 1000

/** The device copy was sealed under a key the server no longer has (or was tampered with). */
export class VaultUnreadableError extends Error {
  constructor() {
    super('The data on this device can’t be opened any more.')
    this.name = 'VaultUnreadableError'
  }
}

/** A sealed list hit its size limit. */
export class VaultFullError extends Error {
  constructor(what: string) {
    super(`You’ve reached the limit for ${what}. Remove some before adding more.`)
    this.name = 'VaultFullError'
  }
}

type Outcome = { ok: true } | { ok: false; reason: 'unreadable' | 'full' }
function check<T extends Outcome>(response: T, what: string): asserts response is Extract<T, { ok: true }> {
  if (response.ok) return
  throw response.reason === 'full' ? new VaultFullError(what) : new VaultUnreadableError()
}

/**
 * Ask the browser not to clear on-device data under storage pressure (it holds
 * budgets, goals and added transactions that exist nowhere else). Best effort.
 */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    return (await navigator.storage.persisted()) || (await navigator.storage.persist())
  } catch {
    return false
  }
}

const inflight = new Map<string, Promise<VaultMeta>>()

/** Pull the full history from the bank, have the server seal it, and store the envelopes. */
export function syncVault(userId: string): Promise<VaultMeta> {
  let pending = inflight.get(userId)
  if (!pending) {
    pending = runSync(userId).finally(() => inflight.delete(userId))
    inflight.set(userId, pending)
  }
  return pending
}

async function runSync(userId: string): Promise<VaultMeta> {
  const asOf = todayIso()
  const from = historyStart(asOf)
  const { transactions, accounts } = transactionsResponseSchema.parse(
    await apiRequest(`/api/transactions?from=${from}&to=${asOf}`),
  )

  const byMonth = new Map<string, Transaction[]>(monthsBetween(from, asOf).map((m) => [m, []]))
  for (const t of transactions) byMonth.get(monthKey(t.date))?.push(t)

  const sealed = await sealSync({
    data: { userId, accounts, months: [...byMonth].map(([month, list]) => ({ month, transactions: list })) },
  })

  const meta = {
    syncedAt: new Date().toISOString(),
    asOf,
    historyFrom: from,
    months: sealed.months.length,
    transactions: transactions.length,
  }
  await vaultDb.replaceSync(userId, sealed.months, sealed.accounts, meta)
  void requestPersistence()
  return { ...meta, userId }
}

/** The device copy if it's fresh, otherwise a new sync. */
export async function ensureVault(userId: string, force = false): Promise<VaultMeta> {
  const meta = await vaultDb.getMeta(userId)
  const fresh = meta && meta.asOf === todayIso() && Date.now() - Date.parse(meta.syncedAt) < STALE_AFTER_MS
  return !force && meta && fresh ? meta : syncVault(userId)
}

export type LoadedDashboard = {
  dashboard: Dashboard
  /** Settings that couldn't be opened and were left out (e.g. sealed under a retired secret). */
  lost: string[]
}

/** Send everything on the device to the server and get the dashboard for a period back. */
export async function loadDashboard(userId: string, period: Period, meta: VaultMeta): Promise<LoadedDashboard> {
  const [months, settings] = await Promise.all([vaultDb.getAllMonths(userId), vaultDb.getSettings(userId)])
  const response = await getDashboard({
    data: { userId, period, asOf: meta.asOf, historyFrom: meta.historyFrom, months, settings },
  })
  if (!response.ok) throw new VaultUnreadableError()
  return { dashboard: response.dashboard, lost: response.lost }
}

/**
 * Writes to one sealed setting run one at a time, across every tab (Web Locks),
 * and each reads the latest stored envelope first, so no edit overwrites another.
 */
const queues = new Map<string, Promise<unknown>>()
function queued<T>(key: string, task: () => Promise<T>): Promise<T> {
  const locked = () =>
    typeof navigator !== 'undefined' && navigator.locks
      ? (navigator.locks.request(`orora:${key}`, task) as Promise<T>)
      : task()
  const next = (queues.get(key) ?? Promise.resolve()).then(locked)
  queues.set(key, next.catch(() => undefined))
  return next
}

type Change<T> = { op: 'upsert'; items: T[] } | { op: 'remove'; ids: string[] }

export function changeBudgetList(userId: string, change: Change<Budget>) {
  return queued(`${userId}:budgets`, async () => {
    const envelope = (await vaultDb.getSettings(userId)).budgets
    const response = await changeBudgets({ data: { userId, envelope, change } })
    check(response, 'budgets')
    await vaultDb.putSetting(userId, 'budgets', response.envelope)
    void requestPersistence()
  })
}

export function changeGoalList(userId: string, change: Change<Goal>) {
  return queued(`${userId}:goals`, async () => {
    const envelope = (await vaultDb.getSettings(userId)).goals
    const response = await changeGoals({ data: { userId, envelope, change } })
    check(response, 'goals')
    await vaultDb.putSetting(userId, 'goals', response.envelope)
    void requestPersistence()
  })
}

/** Move a purchase to another category, or back to the bank's category with `null`. */
export function recategorize(userId: string, transactionId: string, category: SpendingCategory | null) {
  return queued(`${userId}:overrides`, async () => {
    const envelope = (await vaultDb.getSettings(userId)).overrides
    const response = await changeOverride({ data: { userId, envelope, transactionId, category } })
    check(response, 'category changes')
    await vaultDb.putSetting(userId, 'overrides', response.envelope)
  })
}

/** A fresh id for a hand-entered transaction. */
export const newManualId = () => `man_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`

/** Store a transaction the customer typed in. The server appends it to their sealed list. */
export function addTransaction(userId: string, transaction: Transaction) {
  return queued(`${userId}:manual`, async () => {
    const envelope = (await vaultDb.getSettings(userId)).manual
    const response = await addManualTransaction({ data: { userId, envelope, transaction: { ...transaction, source: 'manual' } } })
    check(response, 'added transactions')
    await vaultDb.putSetting(userId, 'manual', response.envelope)
    void requestPersistence()
  })
}

/** Delete a transaction the customer added (used for undo, too). */
export function removeTransaction(userId: string, id: string) {
  return queued(`${userId}:manual`, async () => {
    const envelope = (await vaultDb.getSettings(userId)).manual
    if (!envelope) return
    const response = await removeManualTransaction({ data: { userId, envelope, id } })
    check(response, 'added transactions')
    await vaultDb.putSetting(userId, 'manual', response.envelope)
  })
}

/** Store a reviewed statement and its rows. Shares the queue with hand-added transactions. */
export function importStatement(userId: string, statement: Statement, transactions: Transaction[]) {
  return queued(`${userId}:manual`, async () => {
    const settings = await vaultDb.getSettings(userId)
    const response = await importStatementFn({
      data: {
        userId,
        manual: settings.manual,
        statements: settings.statements,
        statement,
        transactions: transactions.map((t) => ({ ...t, source: 'statement' as const, statementId: statement.id })),
      },
    })
    check(response, 'imported transactions')
    await vaultDb.putSettings(userId, { manual: response.manual, statements: response.statements })
    void requestPersistence()
  })
}

/** Remove a statement and everything imported from it (also the undo for an import). */
export function removeStatement(userId: string, statementId: string) {
  return queued(`${userId}:manual`, async () => {
    const settings = await vaultDb.getSettings(userId)
    if (!settings.statements) return
    const response = await removeStatementFn({
      data: { userId, manual: settings.manual, statements: settings.statements, statementId },
    })
    check(response, 'statements')
    await vaultDb.putSettings(userId, { manual: response.manual, statements: response.statements })
  })
}

/** Decrypt everything on the device into a CSV, via the server (the browser holds no key). */
export async function exportCsv(userId: string): Promise<{ csv: string; count: number }> {
  const [months, settings] = await Promise.all([vaultDb.getAllMonths(userId), vaultDb.getSettings(userId)])
  const response = await exportTransactions({ data: { userId, months, settings } })
  if (!response.ok) throw new VaultUnreadableError()
  return { csv: response.csv, count: response.count }
}

/** Indexes of statement rows that look like transactions already on the device. */
export async function checkDuplicates(userId: string, rows: { date: string; amount: number }[]): Promise<Set<number>> {
  if (!rows.length) return new Set()
  const dates = rows.map((r) => r.date).sort()
  const wanted = monthsBetween(dates[0]!, dates.at(-1)!)
  const [months, settings] = await Promise.all([vaultDb.getMonths(userId, wanted), vaultDb.getSettings(userId)])
  const response = await findDuplicates({ data: { userId, months, manual: settings.manual, rows } })
  if (!response.ok) throw new VaultUnreadableError()
  return new Set(response.duplicates)
}
