import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { addDays, isoDateSchema, monthKeySchema, toIso } from '~/lib/dates'
import { spendingCategorySchema } from '~/lib/spending/categories'
import { buildDashboard } from '~/lib/spending/insights'
import { HISTORY_MONTHS } from '~/lib/spending/periods'
import {
  accountSchema,
  budgetSchema,
  envelopeSchema,
  goalSchema,
  goalsSchema,
  manualTransactionsSchema,
  overridesSchema,
  periodSchema,
  sealedMonthSchema,
  statementSchema,
  statementsSchema,
  storedBudgetsSchema,
  transactionSchema,
  userIdSchema,
  type Account,
  type Envelope,
  type Transaction,
} from '~/lib/spending/schema'
import { open, seal, VaultError } from './vault.server'

// Server functions for the spending vault. Bodies run only on the server; the
// browser gets typed RPC stubs. They seal records for IndexedDB, and turn sealed
// records back into a dashboard without ever handing the key to the browser.
// Request size is capped in src/start.ts, and every input here is bounded.

/**
 * Who is asking. The mock API (MSW) runs inside the browser, so this server
 * can't verify its session tokens and takes the user id at face value. With a
 * real auth backend, verify the session in a request middleware, put the user
 * id on `context`, and drop `userId` from these inputs.
 */
const owner = { userId: userIdSchema }

const monthSlot = (month: string) => `month:${month}`
const settingSlot = (name: string) => `setting:${name}`

/** The device keeps HISTORY_MONTHS of bank data, one envelope each. */
const monthsSchema = z.array(sealedMonthSchema).max(HISTORY_MONTHS + 1)

/** Most transactions the customer can add or import; checked before sealing so the list stays openable. */
const MAX_OWN_TRANSACTIONS = 20_000

/** Expected failures come back as values; anything else is a real error (logged by src/start.ts). */
const unreadable = { ok: false as const, reason: 'unreadable' as const }
const full = { ok: false as const, reason: 'full' as const }

function guard<T>(task: () => T) {
  try {
    return task()
  } catch (error) {
    if (error instanceof VaultError) return unreadable
    throw error
  }
}

/** Seal a fresh sync from the bank: one envelope per month, plus the account list. */
export const sealSync = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      ...owner,
      months: z
        .array(z.object({ month: monthKeySchema, transactions: z.array(transactionSchema).max(2000) }))
        .max(HISTORY_MONTHS + 1),
      accounts: z.array(accountSchema).max(20),
    }),
  )
  .handler(async ({ data }) => ({
    months: data.months.map(({ month, transactions }) => ({
      month,
      count: transactions.length,
      envelope: seal(data.userId, monthSlot(month), transactions),
    })),
    accounts: seal(data.userId, settingSlot('accounts'), data.accounts),
  }))

/**
 * Change budgets or goals by id, applied to the latest sealed list on the
 * device (the browser sends it from inside its write queue), so overlapping
 * edits can't overwrite each other.
 */
const settingChange = <T extends z.ZodType<{ id: string }>>(item: T) =>
  z.discriminatedUnion('op', [
    z.object({ op: z.literal('upsert'), items: z.array(item).min(1).max(30) }),
    z.object({ op: z.literal('remove'), ids: z.array(z.string().max(48)).min(1).max(60) }),
  ])

function applyChange<T extends { id: string }>(list: T[], change: { op: 'upsert'; items: T[] } | { op: 'remove'; ids: string[] }): T[] {
  if (change.op === 'remove') return list.filter((x) => !change.ids.includes(x.id))
  const next = [...list]
  for (const item of change.items) {
    const at = next.findIndex((x) => x.id === item.id)
    if (at === -1) next.push(item)
    else next[at] = item
  }
  return next
}

export const changeBudgets = createServerFn({ method: 'POST' })
  .validator(z.object({ ...owner, envelope: envelopeSchema.optional(), change: settingChange(budgetSchema) }))
  .handler(async ({ data }) =>
    guard(() => {
      const current = data.envelope ? open(data.userId, settingSlot('budgets'), data.envelope, storedBudgetsSchema) : []
      const next = applyChange(current, data.change)
      if (next.length > 60) return full
      return { ok: true as const, envelope: seal(data.userId, settingSlot('budgets'), next) }
    }),
  )

export const changeGoals = createServerFn({ method: 'POST' })
  .validator(z.object({ ...owner, envelope: envelopeSchema.optional(), change: settingChange(goalSchema) }))
  .handler(async ({ data }) =>
    guard(() => {
      const current = data.envelope ? open(data.userId, settingSlot('goals'), data.envelope, goalsSchema) : []
      const next = applyChange(current, data.change)
      if (next.length > 30) return full
      return { ok: true as const, envelope: seal(data.userId, settingSlot('goals'), next) }
    }),
  )

/** Move one purchase to another category (or back to the bank's with `null`). */
export const changeOverride = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      ...owner,
      envelope: envelopeSchema.optional(),
      transactionId: z.string().max(64),
      category: spendingCategorySchema.nullable(),
    }),
  )
  .handler(async ({ data }) =>
    guard(() => {
      const overrides = data.envelope ? open(data.userId, settingSlot('overrides'), data.envelope, overridesSchema) : {}
      if (data.category) overrides[data.transactionId] = data.category
      else delete overrides[data.transactionId]
      return { ok: true as const, envelope: seal(data.userId, settingSlot('overrides'), overrides) }
    }),
  )

/** A transaction typed in by the customer: tagged as manual, and never dated in the future. */
const newTransactionSchema = transactionSchema
  .extend({ id: z.string().regex(/^man_[A-Za-z0-9]{6,32}$/), source: z.literal('manual') })
  .refine((t) => t.date <= addDays(toIso(new Date()), 1), { message: 'Transactions can’t be in the future' })

const openOwn = (userId: string, envelope: Envelope | undefined): Transaction[] =>
  envelope ? open(userId, settingSlot('manual'), envelope, manualTransactionsSchema) : []

/** Add one hand-entered transaction to the sealed list in a single round trip. */
export const addManualTransaction = createServerFn({ method: 'POST' })
  .validator(z.object({ ...owner, envelope: envelopeSchema.optional(), transaction: newTransactionSchema }))
  .handler(async ({ data }) =>
    guard(() => {
      const list = openOwn(data.userId, data.envelope)
      const next = [...list.filter((t) => t.id !== data.transaction.id), data.transaction]
      if (next.length > MAX_OWN_TRANSACTIONS) return full
      return { ok: true as const, envelope: seal(data.userId, settingSlot('manual'), next) }
    }),
  )

/** Remove a hand-entered transaction (bank transactions can't be removed). */
export const removeManualTransaction = createServerFn({ method: 'POST' })
  .validator(z.object({ ...owner, envelope: envelopeSchema, id: z.string().max(48) }))
  .handler(async ({ data }) =>
    guard(() => ({
      ok: true as const,
      envelope: seal(
        data.userId,
        settingSlot('manual'),
        openOwn(data.userId, data.envelope).filter((t) => t.id !== data.id),
      ),
    })),
  )

/** Rows read from a statement, ready to store: tagged with the statement they came from. */
const importedTransactionSchema = transactionSchema.extend({
  id: z.string().regex(/^stm_[A-Za-z0-9_]{6,40}$/),
  source: z.literal('statement'),
  statementId: z.string().max(48),
})

/** Store a reviewed statement: its rows join the customer's own transactions, and it's listed for later removal. */
export const importStatement = createServerFn({ method: 'POST' })
  .validator(
    z
      .object({
        ...owner,
        manual: envelopeSchema.optional(),
        statements: envelopeSchema.optional(),
        statement: statementSchema,
        transactions: z.array(importedTransactionSchema).min(1).max(2000),
      })
      .refine(
        (d) => d.transactions.every((t) => t.statementId === d.statement.id && t.accountId === d.statement.account.id),
        'Every imported transaction must belong to the statement being imported',
      ),
  )
  .handler(async ({ data }) =>
    guard(() => {
      const { userId, statement } = data
      const own = [...openOwn(userId, data.manual).filter((t) => t.statementId !== statement.id), ...data.transactions]
      if (own.length > MAX_OWN_TRANSACTIONS) return full
      const statements = data.statements ? open(userId, settingSlot('statements'), data.statements, statementsSchema) : []
      return {
        ok: true as const,
        manual: seal(userId, settingSlot('manual'), own),
        statements: seal(userId, settingSlot('statements'), [...statements.filter((s) => s.id !== statement.id), statement]),
      }
    }),
  )

/** Remove a statement and every transaction imported from it. */
export const removeStatement = createServerFn({ method: 'POST' })
  .validator(z.object({ ...owner, manual: envelopeSchema.optional(), statements: envelopeSchema, statementId: z.string().max(48) }))
  .handler(async ({ data }) =>
    guard(() => {
      const { userId, statementId } = data
      const statements = open(userId, settingSlot('statements'), data.statements, statementsSchema)
      return {
        ok: true as const,
        manual: seal(userId, settingSlot('manual'), openOwn(userId, data.manual).filter((t) => t.statementId !== statementId)),
        statements: seal(userId, settingSlot('statements'), statements.filter((s) => s.id !== statementId)),
      }
    }),
  )

/**
 * Which statement rows already exist on the device (same day, same amount),
 * so the review step can leave them unticked. Each existing transaction
 * matches at most one row.
 */
export const findDuplicates = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      ...owner,
      months: monthsSchema,
      manual: envelopeSchema.optional(),
      rows: z.array(z.object({ date: isoDateSchema, amount: z.number().int() })).max(2000),
    }),
  )
  .handler(async ({ data }) =>
    guard(() => {
      const { userId } = data
      const existing = [
        ...data.months.flatMap((m) => open(userId, monthSlot(m.month), m.envelope, z.array(transactionSchema))),
        ...openOwn(userId, data.manual),
      ]
      const pool = new Map<string, number>()
      for (const t of existing) pool.set(`${t.date}|${t.amount}`, (pool.get(`${t.date}|${t.amount}`) ?? 0) + 1)
      const duplicates: number[] = []
      data.rows.forEach((row, index) => {
        const key = `${row.date}|${row.amount}`
        const left = pool.get(key) ?? 0
        if (left > 0) {
          duplicates.push(index)
          pool.set(key, left - 1)
        }
      })
      return { ok: true as const, duplicates }
    }),
  )

const settingsSchema = z.object({
  budgets: envelopeSchema.optional(),
  goals: envelopeSchema.optional(),
  overrides: envelopeSchema.optional(),
  accounts: envelopeSchema.optional(),
  manual: envelopeSchema.optional(),
  statements: envelopeSchema.optional(),
})
type SettingsInput = z.infer<typeof settingsSchema>

/**
 * Open every setting on its own: one that can't be opened (tampered, or sealed
 * under a secret this server no longer has) is reported and set aside instead
 * of taking the whole dashboard down with it.
 */
function openSettings(userId: string, settings: SettingsInput) {
  const lost: string[] = []
  const read = <T,>(name: keyof SettingsInput, schema: z.ZodType<T>, fallback: T): T => {
    const envelope = settings[name]
    if (!envelope) return fallback
    try {
      return open(userId, settingSlot(name), envelope, schema)
    } catch (error) {
      if (!(error instanceof VaultError)) throw error
      lost.push(name)
      return fallback
    }
  }
  return {
    budgets: read('budgets', storedBudgetsSchema, []),
    goals: read('goals', goalsSchema, []),
    overrides: read('overrides', overridesSchema, {}),
    accounts: read('accounts', z.array(accountSchema), [] as Account[]),
    manual: read('manual', manualTransactionsSchema, []),
    statements: read('statements', statementsSchema, []),
    lost,
  }
}

const csvCell = (value: string | number) => {
  const text = String(value)
  if (/^-?\d+(\.\d+)?$/.test(text)) return text
  // Quote everything that could break a row, and defuse spreadsheet formulas (=, +, -, @ at the start).
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safe) || safe !== text ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** Every transaction on the device, decrypted into a CSV the customer can download. */
export const exportTransactions = createServerFn({ method: 'POST' })
  .validator(z.object({ ...owner, months: monthsSchema, settings: settingsSchema }))
  .handler(async ({ data }) =>
    guard(() => {
      const { userId } = data
      const banked = data.months.flatMap((m) => open(userId, monthSlot(m.month), m.envelope, z.array(transactionSchema)))
      const s = openSettings(userId, data.settings)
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
      return { ok: true as const, csv: [header, ...rows].join('\r\n'), count: rows.length }
    }),
  )

/**
 * Open the sealed months and settings and compute the dashboard. Every month
 * on the device is sent: goals and date-range budgets add up their whole
 * history, so the result can't depend on which period is on screen.
 */
export const getDashboard = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      ...owner,
      period: periodSchema,
      asOf: isoDateSchema,
      historyFrom: isoDateSchema,
      months: monthsSchema,
      settings: settingsSchema,
    }),
  )
  .handler(async ({ data }) =>
    guard(() => {
      const { userId } = data
      const banked = data.months.flatMap((m) => open(userId, monthSlot(m.month), m.envelope, z.array(transactionSchema)))
      const s = openSettings(userId, data.settings)
      // Accounts known only from uploaded statements join the bank's own list.
      const accounts = [...s.accounts]
      for (const st of s.statements) if (!accounts.some((a) => a.id === st.account.id)) accounts.push(st.account)
      return {
        ok: true as const,
        lost: s.lost,
        dashboard: buildDashboard({
          period: data.period,
          asOf: data.asOf,
          historyFrom: data.historyFrom,
          transactions: [...banked, ...s.manual],
          budgets: s.budgets,
          goals: s.goals,
          overrides: s.overrides,
          accounts,
          statements: s.statements,
        }),
      }
    }),
  )
