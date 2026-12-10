import { z } from 'zod'
import { ApiError, apiRequest } from '~/lib/api'
import { open, seal, VaultError } from '~/lib/crypto/envelope'
import { monthKey, monthsBetween, todayIso } from '~/lib/dates'
import { vaultKey } from '~/lib/keyring'
import { registerSignOutCleanup } from '~/lib/session-reset'
import { vaultDb, type VaultMeta } from '~/lib/vault-db'
import * as messages from '~/paraglide/messages.js'
import { editSettings } from './backup'
import type { SpendingCategory } from './categories'
import { withLink, withoutGoals, withoutLink } from './goal-links'
import { buildDashboard, type Dashboard } from './insights'
import { historyStart } from './periods'
import {
  visibleBank,
  withHidden,
  withOwnRestored,
  withoutHidden,
  withoutHiddenFor,
  withoutOwn,
  type RemovedOwn,
  type RemovedStatement,
} from './removal'
import {
  accountSchema,
  goalLinksSchema,
  goalsSchema,
  hiddenTransactionsSchema,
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
  type GoalLinks,
  type Period,
  type SealedMonth,
  type SettingName,
  type Statement,
  type Transaction,
} from './schema'
import { openSetting, requestPersistence, sealSetting, VaultUnreadableError } from './sealed'

export { requestPersistence, VaultUnreadableError }

// Records are sealed and opened only in this browser; the backup holds the same sealed envelopes.

/** Re-pull from the bank when the copy on the device is older than this, or from another day. */
const STALE_AFTER_MS = 6 * 60 * 60 * 1000

/** Most budgets, goals and own transactions an account can keep. */
const LIMITS = { budgets: 60, goals: 30, ownTransactions: 20_000 }

const FULL = {
  budgets: messages.error_vault_full_budgets,
  goals: messages.error_vault_full_goals,
  added: messages.error_vault_full_added_transactions,
  imported: messages.error_vault_full_imported_transactions,
}

export class VaultFullError extends Error {
  constructor(what: keyof typeof FULL) {
    super(FULL[what]())
    this.name = 'VaultFullError'
  }
}

const monthSlot = (month: string) => `month:${month}`

async function openMonths(userId: string, months: SealedMonth[]): Promise<Transaction[]> {
  const key = vaultKey(userId)
  try {
    const opened = await Promise.all(months.map((sealed) => open(key, userId, monthSlot(sealed.month), sealed.envelope, z.array(transactionSchema))))
    return opened.flat()
  } catch (error) {
    if (error instanceof VaultError) throw new VaultUnreadableError()
    throw error
  }
}

const inflight = new Map<string, Promise<VaultMeta>>()
// A sync started for a session that ended mustn't be joined by the next one.
registerSignOutCleanup(() => inflight.clear())

/** Concurrent calls for one account share a single sync. */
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

  const byMonth = new Map<string, Transaction[]>(monthsBetween(from, asOf).map((month) => [month, []]))
  for (const transaction of transactions) byMonth.get(monthKey(transaction.date))?.push(transaction)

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

/** `syncError` says why the bank couldn't be reached this time, if it couldn't. */
export type EnsuredVault = { meta: VaultMeta; syncError: Error | null }

/** The session ended: nothing more should be built for it. */
const sessionOver = (error: unknown) => error instanceof ApiError && (error.code === 'signed_out' || error.code === 'unauthorized')

// The device copy if fresh, else a sync; a failed sync still builds the dashboard and shows the error.
export async function ensureVault(userId: string, force = false): Promise<EnsuredVault> {
  const meta = await vaultDb.getMeta(userId)
  const fresh = meta && meta.asOf === todayIso() && Date.now() - Date.parse(meta.syncedAt) < STALE_AFTER_MS
  if (!force && meta && fresh) return { meta, syncError: null }
  try {
    return { meta: await syncVault(userId), syncError: null }
  } catch (error) {
    if (sessionOver(error)) throw error
    console.warn('[vault] syncing with the bank failed; building from what’s on this device', error)
    const failed = error instanceof Error ? error : new Error('The bank couldn’t be reached.')
    if (meta) return { meta, syncError: failed }
    const asOf = todayIso()
    // Never stored: the next load tries the bank again.
    const stand: VaultMeta = { userId, syncedAt: new Date(0).toISOString(), asOf, historyFrom: historyStart(asOf), months: 0, transactions: 0 }
    return { meta: stand, syncError: failed }
  }
}

export type LoadedDashboard = {
  dashboard: Dashboard
  /** Settings that couldn't be opened and were left out. */
  lost: string[]
}

type SettingEnvelopes = Partial<Record<SettingName, Envelope>>

/** One setting that won't open (tampered with) is set aside instead of taking the dashboard down. */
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
  const [budgets, goals, overrides, accounts, manual, statements, hidden, goalLinks] = await Promise.all([
    read('budgets', storedBudgetsSchema, []),
    read('goals', goalsSchema, []),
    read('overrides', overridesSchema, {}),
    read('accounts', z.array(accountSchema), [] as Account[]),
    read('manual', manualTransactionsSchema, []),
    read('statements', statementsSchema, []),
    read('hidden', hiddenTransactionsSchema, []),
    read('goalLinks', goalLinksSchema, {}),
  ])
  return { budgets, goals, overrides, accounts, manual, statements, hidden, goalLinks, lost }
}

/** Every month is opened: goals and dated budgets add up their whole history, whatever the period. */
export async function loadDashboard(userId: string, period: Period, meta: VaultMeta): Promise<LoadedDashboard> {
  const [months, settings] = await Promise.all([vaultDb.getAllMonths(userId), vaultDb.getSettings(userId)])
  const [banked, saved] = await Promise.all([openMonths(userId, months), openSettings(userId, settings)])
  // Accounts known only from uploaded statements join the bank's own list.
  const accounts = [...saved.accounts]
  for (const statement of saved.statements) if (!accounts.some((account) => account.id === statement.account.id)) accounts.push(statement.account)
  return {
    lost: saved.lost,
    dashboard: buildDashboard({
      period,
      asOf: meta.asOf,
      historyFrom: meta.historyFrom,
      // Bank transactions the customer removed stay out; their own are never filtered.
      transactions: [...visibleBank(banked, saved.hidden), ...saved.manual],
      budgets: saved.budgets,
      goals: saved.goals,
      overrides: saved.overrides,
      accounts,
      statements: saved.statements,
      hidden: saved.hidden,
      goalLinks: saved.goalLinks,
    }),
  }
}

type Change<T> = { op: 'upsert'; items: T[] } | { op: 'remove'; ids: string[] }

function applyChange<T extends { id: string }>(list: T[], change: Change<T>): T[] {
  if (change.op === 'remove') return list.filter((entry) => !change.ids.includes(entry.id))
  const next = [...list]
  for (const item of change.items) {
    const at = next.findIndex((entry) => entry.id === item.id)
    if (at === -1) next.push(item)
    else next[at] = item
  }
  return next
}

// Each change goes through editSettings: backup first, then this device, taking turns across tabs.

export function changeBudgetList(userId: string, change: Change<Budget>) {
  return editSettings(userId, ['budgets'], ({ budgets }) => {
    const next = applyChange(budgets, change)
    if (next.length > LIMITS.budgets) throw new VaultFullError('budgets')
    return { budgets: next }
  })
}

export function changeGoalList(userId: string, change: Change<Goal>) {
  if (change.op === 'remove') {
    // A removed goal's links go with it, in the same save, so nothing is left counting towards it.
    return editSettings(userId, ['goals', 'goalLinks'], ({ goals, goalLinks }) => ({
      goals: applyChange(goals, change),
      goalLinks: withoutGoals(goalLinks, change.ids),
    }))
  }
  return editSettings(userId, ['goals'], ({ goals }) => {
    const next = applyChange(goals, change)
    if (next.length > LIMITS.goals) throw new VaultFullError('goals')
    return { goals: next }
  })
}

/** GoalLinkError when it already counts towards another goal, even one another device linked. */
export function linkToGoal(userId: string, transactionId: string, goalId: string) {
  return editSettings(userId, ['goalLinks'], ({ goalLinks }) => ({ goalLinks: withLink(goalLinks, transactionId, goalId) }))
}

/** Also the undo for linking. */
export function unlinkFromGoal(userId: string, transactionId: string) {
  return editSettings(userId, ['goalLinks'], ({ goalLinks }) => ({ goalLinks: withoutLink(goalLinks, transactionId) }))
}

/** The undo for removing a goal: it and the transactions that counted towards it, in one save. */
export function restoreGoal(userId: string, goal: Goal, links: GoalLinks) {
  return editSettings(userId, ['goals', 'goalLinks'], ({ goals, goalLinks }) => {
    const next = applyChange(goals, { op: 'upsert', items: [goal] })
    if (next.length > LIMITS.goals) throw new VaultFullError('goals')
    // A transaction linked to another goal since keeps that link.
    const back = Object.entries(links).filter(([transactionId, goalId]) => goalId === goal.id && !(transactionId in goalLinks))
    return { goals: next, goalLinks: { ...goalLinks, ...Object.fromEntries(back) } }
  })
}

/** `null` puts it back in the bank's category. */
export function recategorize(userId: string, transactionId: string, category: SpendingCategory | null) {
  return editSettings(userId, ['overrides'], ({ overrides }) => {
    const next = { ...overrides }
    if (category) next[transactionId] = category
    else delete next[transactionId]
    return { overrides: next }
  })
}

/** Several at once, in one save; `null` puts one back in the bank's category. */
export function recategorizeMany(userId: string, changes: Record<string, SpendingCategory | null>) {
  return editSettings(userId, ['overrides'], ({ overrides }) => {
    const next = { ...overrides }
    for (const [id, category] of Object.entries(changes)) {
      if (category) next[id] = category
      else delete next[id]
    }
    return { overrides: next }
  })
}

export const newManualId = () => `man_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`

const openOwn = (userId: string, envelope: Envelope | undefined) => openSetting(userId, 'manual', envelope, manualTransactionsSchema, [])

export function addTransaction(userId: string, transaction: Transaction) {
  return editSettings(userId, ['manual'], ({ manual }) => {
    const next = [...manual.filter((existing) => existing.id !== transaction.id), { ...transaction, source: 'manual' as const }]
    if (next.length > LIMITS.ownTransactions) throw new VaultFullError('added')
    return { manual: next }
  })
}

/** The undo for adding one. */
export function removeTransaction(userId: string, id: string) {
  return editSettings(userId, ['manual'], ({ manual }) => ({ manual: manual.filter((transaction) => transaction.id !== id) }))
}

/** Statements are recounted (an empty one goes too). Returns what was removed, for Undo. */
export async function removeOwnTransactions(userId: string, ids: string[]): Promise<RemovedOwn> {
  let removed: RemovedOwn = { rows: [], statements: [] }
  await editSettings(userId, ['manual', 'statements'], ({ manual, statements }) => {
    const next = withoutOwn(manual, statements, ids)
    // The change can run again on a newer copy; what the last run removed is what counts.
    removed = next.removed
    return { manual: next.manual, statements: next.statements }
  })
  return removed
}

/** Undo for removeOwnTransactions: rows come back exactly as they were. */
export function restoreOwnTransactions(userId: string, removed: RemovedOwn) {
  return editSettings(userId, ['manual', 'statements'], ({ manual, statements }) => {
    const next = withOwnRestored(manual, statements, removed)
    if (next.manual.length > LIMITS.ownTransactions) throw new VaultFullError('added')
    return next
  })
}

/** The bank still has them, so they're kept out by id, which survives every sync. */
export function hideTransactions(userId: string, rows: Pick<Transaction, 'id' | 'accountId' | 'date'>[]) {
  const hiddenAt = new Date().toISOString()
  return editSettings(userId, ['hidden'], ({ hidden }) => ({ hidden: withHidden(hidden, rows, hiddenAt, historyStart(todayIso())) }))
}

/** Bring removed bank transactions back (Undo, or "Bring back" on Accounts). */
export function unhideTransactions(userId: string, ids: string[]) {
  return editSettings(userId, ['hidden'], ({ hidden }) => ({ hidden: withoutHidden(hidden, ids) }))
}

/** For accounts that stopped syncing, so connecting them again brings everything back fresh. */
export function forgetHiddenAccounts(userId: string, accountIds: string[]) {
  return editSettings(userId, ['hidden'], ({ hidden }) => ({ hidden: withoutHiddenFor(hidden, accountIds) }))
}

/** Store a reviewed statement and its rows, together. */
export function importStatement(userId: string, statement: Statement, transactions: Transaction[]) {
  return editSettings(userId, ['manual', 'statements'], ({ manual, statements }) => {
    const rows = transactions.map((transaction) => ({ ...transaction, source: 'statement' as const, statementId: statement.id }))
    const own = [...manual.filter((transaction) => transaction.statementId !== statement.id), ...rows]
    if (own.length > LIMITS.ownTransactions) throw new VaultFullError('imported')
    return { manual: own, statements: [...statements.filter((existing) => existing.id !== statement.id), statement] }
  })
}

/** Also the undo for an import. Returns what was removed, to put back; null if already gone. */
export async function removeStatement(userId: string, statementId: string): Promise<RemovedStatement | null> {
  let removed: RemovedStatement | null = null
  await editSettings(userId, ['manual', 'statements'], ({ manual, statements }) => {
    const statement = statements.find((candidate) => candidate.id === statementId)
    removed = statement ? { statement, rows: manual.filter((transaction) => transaction.statementId === statementId) } : null
    return {
      manual: manual.filter((transaction) => transaction.statementId !== statementId),
      statements: statements.filter((existing) => existing.id !== statementId),
    }
  })
  return removed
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
  const [banked, saved] = await Promise.all([openMonths(userId, months), openSettings(userId, settings)])
  const accountName = new Map<string, string>(
    [...saved.accounts, ...saved.statements.map((statement) => statement.account)].map((account) => [
      account.id,
      `${account.name.startsWith(account.institution) ? account.name : `${account.institution} ${account.name}`} ·· ${account.mask}`,
    ]),
  )
  const rows = [...visibleBank(banked, saved.hidden), ...saved.manual]
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .map((transaction) =>
      [
        transaction.date,
        transaction.merchant,
        transaction.description,
        (transaction.amount < 0 && saved.overrides[transaction.id]) || transaction.category,
        (transaction.amount / 100).toFixed(2),
        accountName.get(transaction.accountId) ?? transaction.accountId,
        transaction.source ?? 'bank',
      ]
        .map(csvCell)
        .join(','),
    )
  const header = [
    messages.export_csv_column_date(),
    messages.export_csv_column_merchant(),
    messages.export_csv_column_description(),
    messages.export_csv_column_category(),
    messages.export_csv_column_amount(),
    messages.export_csv_column_account(),
    messages.export_csv_column_source(),
  ]
    .map(csvCell)
    .join(',')
  return { csv: [header, ...rows].join('\r\n'), count: rows.length }
}

/** Rows matching a transaction already here (same day and amount); each existing one matches once. */
export async function checkDuplicates(userId: string, rows: { date: string; amount: number }[]): Promise<Set<number>> {
  const dates = rows.map((row) => row.date).sort()
  const [first] = dates
  const last = dates.at(-1)
  if (first === undefined || last === undefined) return new Set()
  const wanted = monthsBetween(first, last)
  const [months, settings] = await Promise.all([vaultDb.getMonths(userId, wanted), vaultDb.getSettings(userId)])
  const hidden = await openSetting(userId, 'hidden', settings.hidden, hiddenTransactionsSchema, [])
  // Only what the customer can see: a bank transaction they removed doesn't count as already here.
  const existing = [...visibleBank(await openMonths(userId, months), hidden), ...(await openOwn(userId, settings.manual))]
  const pool = new Map<string, number>()
  for (const transaction of existing) pool.set(`${transaction.date}|${transaction.amount}`, (pool.get(`${transaction.date}|${transaction.amount}`) ?? 0) + 1)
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
