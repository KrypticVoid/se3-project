import { z } from 'zod'
import { apiRequest } from '~/lib/api'
import { open, seal, VaultError } from '~/lib/crypto/envelope'
import { monthKey, monthsBetween, todayIso } from '~/lib/dates'
import { vaultKey } from '~/lib/keyring'
import { vaultDb, type VaultMeta } from '~/lib/vault-db'
import type { SpendingCategory } from './categories'
import { buildDashboard, type Dashboard } from './insights'
import { historyStart } from './periods'
import {
  accountSchema,
  goalsSchema,
  manualTransactionsSchema,
  overridesSchema,
  statementsSchema,
  storedBudgetsSchema,
  transactionSchema,
  transactionsResponseSchema,
  type Account,
  type Budget,
  type Envelope,
  type Goal,
  type Period,
  type SealedMonth,
  type SettingName,
  type Statement,
  type Transaction,
} from './schema'

// Browser-side orchestration. The flow, every time:
//
//   bank API (MSW) ──plaintext──▶ seal here ──envelopes──▶ IndexedDB
//   IndexedDB ──envelopes──▶ open here ──▶ insights ──▶ React (memory only)
//
// Records are sealed and opened in this browser with the account's data key
// (src/lib/keyring.ts), which only the password or recovery code unlocks. No
// server ever sees them: plaintext transactions are never stored or sent.

/** Re-pull from the bank when the copy on the device is older than this, or from another day. */
const STALE_AFTER_MS = 6 * 60 * 60 * 1000

/** Most budgets, goals and own transactions an account can keep. */
const LIMITS = { budgets: 60, goals: 30, ownTransactions: 20_000 }

/** The device copy won't open with this account's key (or was tampered with). */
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

const monthSlot = (month: string) => `month:${month}`
const settingSlot = (name: SettingName) => `setting:${name}`

const sealSetting = (userId: string, name: SettingName, value: unknown) => seal(vaultKey(userId), userId, settingSlot(name), value)

/** Open a sealed setting; one that won't open stops the change instead of overwriting it. */
async function openSetting<T>(userId: string, name: SettingName, envelope: Envelope | undefined, schema: z.ZodType<T>, fallback: T) {
  if (!envelope) return fallback
  try {
    return await open(vaultKey(userId), userId, settingSlot(name), envelope, schema)
  } catch (error) {
    if (error instanceof VaultError) throw new VaultUnreadableError()
    throw error
  }
}

async function openMonths(userId: string, months: SealedMonth[]): Promise<Transaction[]> {
  const key = vaultKey(userId)
  try {
    const opened = await Promise.all(months.map((m) => open(key, userId, monthSlot(m.month), m.envelope, z.array(transactionSchema))))
    return opened.flat()
  } catch (error) {
    if (error instanceof VaultError) throw new VaultUnreadableError()
    throw error
  }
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

  const key = vaultKey(userId)
  const months: SealedMonth[] = await Promise.all(
    [...byMonth].map(async ([month, list]) => ({ month, count: list.length, envelope: await seal(key, userId, monthSlot(month), list) })),
  )
  const sealedAccounts = await sealSetting(userId, 'accounts', accounts)

  const meta = {
    syncedAt: new Date().toISOString(),
    asOf,
    historyFrom: from,
    months: months.length,
    transactions: transactions.length,
  }
  await vaultDb.replaceSync(userId, months, sealedAccounts, meta)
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
  /** Settings that couldn't be opened and were left out. */
  lost: string[]
}

type SettingEnvelopes = Partial<Record<SettingName, Envelope>>

/**
 * Open every setting on its own: one that can't be opened (tampered with) is
 * reported and set aside instead of taking the whole dashboard down with it.
 */
async function openSettings(userId: string, settings: SettingEnvelopes) {
  const lost: string[] = []
  const read = async <T,>(name: SettingName, schema: z.ZodType<T>, fallback: T): Promise<T> => {
    try {
      return await openSetting(userId, name, settings[name], schema, fallback)
    } catch (error) {
      if (!(error instanceof VaultUnreadableError)) throw error
      lost.push(name)
      return fallback
    }
  }
  const [budgets, goals, overrides, accounts, manual, statements] = await Promise.all([
    read('budgets', storedBudgetsSchema, []),
    read('goals', goalsSchema, []),
    read('overrides', overridesSchema, {}),
    read('accounts', z.array(accountSchema), [] as Account[]),
    read('manual', manualTransactionsSchema, []),
    read('statements', statementsSchema, []),
  ])
  return { budgets, goals, overrides, accounts, manual, statements, lost }
}

/**
 * Open everything on the device and work out the dashboard for a period. Every
 * month is opened: goals and date-range budgets add up their whole history, so
 * the result can't depend on which period is on screen.
 */
export async function loadDashboard(userId: string, period: Period, meta: VaultMeta): Promise<LoadedDashboard> {
  const [months, settings] = await Promise.all([vaultDb.getAllMonths(userId), vaultDb.getSettings(userId)])
  const [banked, s] = await Promise.all([openMonths(userId, months), openSettings(userId, settings)])
  // Accounts known only from uploaded statements join the bank's own list.
  const accounts = [...s.accounts]
  for (const st of s.statements) if (!accounts.some((a) => a.id === st.account.id)) accounts.push(st.account)
  return {
    lost: s.lost,
    dashboard: buildDashboard({
      period,
      asOf: meta.asOf,
      historyFrom: meta.historyFrom,
      transactions: [...banked, ...s.manual],
      budgets: s.budgets,
      goals: s.goals,
      overrides: s.overrides,
      accounts,
      statements: s.statements,
    }),
  }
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

function applyChange<T extends { id: string }>(list: T[], change: Change<T>): T[] {
  if (change.op === 'remove') return list.filter((x) => !change.ids.includes(x.id))
  const next = [...list]
  for (const item of change.items) {
    const at = next.findIndex((x) => x.id === item.id)
    if (at === -1) next.push(item)
    else next[at] = item
  }
  return next
}

export function changeBudgetList(userId: string, change: Change<Budget>) {
  return queued(`${userId}:budgets`, async () => {
    const current = await openSetting(userId, 'budgets', (await vaultDb.getSettings(userId)).budgets, storedBudgetsSchema, [])
    const next = applyChange(current, change)
    if (next.length > LIMITS.budgets) throw new VaultFullError('budgets')
    await vaultDb.putSetting(userId, 'budgets', await sealSetting(userId, 'budgets', next))
    void requestPersistence()
  })
}

export function changeGoalList(userId: string, change: Change<Goal>) {
  return queued(`${userId}:goals`, async () => {
    const current = await openSetting(userId, 'goals', (await vaultDb.getSettings(userId)).goals, goalsSchema, [])
    const next = applyChange(current, change)
    if (next.length > LIMITS.goals) throw new VaultFullError('goals')
    await vaultDb.putSetting(userId, 'goals', await sealSetting(userId, 'goals', next))
    void requestPersistence()
  })
}

/** Move a purchase to another category, or back to the bank's category with `null`. */
export function recategorize(userId: string, transactionId: string, category: SpendingCategory | null) {
  return queued(`${userId}:overrides`, async () => {
    const overrides = await openSetting(userId, 'overrides', (await vaultDb.getSettings(userId)).overrides, overridesSchema, {})
    if (category) overrides[transactionId] = category
    else delete overrides[transactionId]
    await vaultDb.putSetting(userId, 'overrides', await sealSetting(userId, 'overrides', overrides))
  })
}

/** A fresh id for a hand-entered transaction. */
export const newManualId = () => `man_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`

const openOwn = (userId: string, envelope: Envelope | undefined) => openSetting(userId, 'manual', envelope, manualTransactionsSchema, [])

/** Store a transaction the customer typed in, appended to their sealed list. */
export function addTransaction(userId: string, transaction: Transaction) {
  return queued(`${userId}:manual`, async () => {
    const list = await openOwn(userId, (await vaultDb.getSettings(userId)).manual)
    const next = [...list.filter((t) => t.id !== transaction.id), { ...transaction, source: 'manual' as const }]
    if (next.length > LIMITS.ownTransactions) throw new VaultFullError('added transactions')
    await vaultDb.putSetting(userId, 'manual', await sealSetting(userId, 'manual', next))
    void requestPersistence()
  })
}

/** Delete a transaction the customer added (used for undo, too). */
export function removeTransaction(userId: string, id: string) {
  return queued(`${userId}:manual`, async () => {
    const envelope = (await vaultDb.getSettings(userId)).manual
    if (!envelope) return
    const next = (await openOwn(userId, envelope)).filter((t) => t.id !== id)
    await vaultDb.putSetting(userId, 'manual', await sealSetting(userId, 'manual', next))
  })
}

/** Store a reviewed statement and its rows. Shares the queue with hand-added transactions. */
export function importStatement(userId: string, statement: Statement, transactions: Transaction[]) {
  return queued(`${userId}:manual`, async () => {
    const settings = await vaultDb.getSettings(userId)
    const rows = transactions.map((t) => ({ ...t, source: 'statement' as const, statementId: statement.id }))
    const own = [...(await openOwn(userId, settings.manual)).filter((t) => t.statementId !== statement.id), ...rows]
    if (own.length > LIMITS.ownTransactions) throw new VaultFullError('imported transactions')
    const statements = await openSetting(userId, 'statements', settings.statements, statementsSchema, [])
    await vaultDb.putSettings(userId, {
      manual: await sealSetting(userId, 'manual', own),
      statements: await sealSetting(userId, 'statements', [...statements.filter((s) => s.id !== statement.id), statement]),
    })
    void requestPersistence()
  })
}

/** Remove a statement and everything imported from it (also the undo for an import). */
export function removeStatement(userId: string, statementId: string) {
  return queued(`${userId}:manual`, async () => {
    const settings = await vaultDb.getSettings(userId)
    if (!settings.statements) return
    const statements = await openSetting(userId, 'statements', settings.statements, statementsSchema, [])
    const own = await openOwn(userId, settings.manual)
    await vaultDb.putSettings(userId, {
      manual: await sealSetting(userId, 'manual', own.filter((t) => t.statementId !== statementId)),
      statements: await sealSetting(userId, 'statements', statements.filter((s) => s.id !== statementId)),
    })
  })
}

const csvCell = (value: string | number) => {
  const text = String(value)
  if (/^-?\d+(\.\d+)?$/.test(text)) return text
  // Quote everything that could break a row, and defuse spreadsheet formulas (=, +, -, @ at the start).
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safe) || safe !== text ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** Every transaction on the device, decrypted here into a CSV the customer can download. */
export async function exportCsv(userId: string): Promise<{ csv: string; count: number }> {
  const [months, settings] = await Promise.all([vaultDb.getAllMonths(userId), vaultDb.getSettings(userId)])
  const [banked, s] = await Promise.all([openMonths(userId, months), openSettings(userId, settings)])
  const accountName = new Map<string, string>(
    [...s.accounts, ...s.statements.map((st) => st.account)].map((a) => [
      a.id,
      `${a.name.startsWith(a.institution) ? a.name : `${a.institution} ${a.name}`} ··${a.mask}`,
    ]),
  )
  const rows = [...banked, ...s.manual]
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .map((t) =>
      [
        t.date,
        t.merchant,
        t.description,
        (t.amount < 0 && s.overrides[t.id]) || t.category,
        (t.amount / 100).toFixed(2),
        accountName.get(t.accountId) ?? t.accountId,
        t.source ?? 'bank',
      ]
        .map(csvCell)
        .join(','),
    )
  const header = 'Date,Merchant,Description,Category,Amount (ZAR),Account,Source'
  return { csv: [header, ...rows].join('\r\n'), count: rows.length }
}

/**
 * Indexes of statement rows that look like transactions already on the device
 * (same day, same amount), so the review step can leave them unticked. Each
 * existing transaction matches at most one row.
 */
export async function checkDuplicates(userId: string, rows: { date: string; amount: number }[]): Promise<Set<number>> {
  if (!rows.length) return new Set()
  const dates = rows.map((r) => r.date).sort()
  const wanted = monthsBetween(dates[0]!, dates.at(-1)!)
  const [months, settings] = await Promise.all([vaultDb.getMonths(userId, wanted), vaultDb.getSettings(userId)])
  const existing = [...(await openMonths(userId, months)), ...(await openOwn(userId, settings.manual))]
  const pool = new Map<string, number>()
  for (const t of existing) pool.set(`${t.date}|${t.amount}`, (pool.get(`${t.date}|${t.amount}`) ?? 0) + 1)
  const duplicates = new Set<number>()
  rows.forEach((row, index) => {
    const key = `${row.date}|${row.amount}`
    const left = pool.get(key) ?? 0
    if (left > 0) {
      duplicates.add(index)
      pool.set(key, left - 1)
    }
  })
  return duplicates
}
