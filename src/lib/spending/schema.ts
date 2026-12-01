import { z } from 'zod'
import { aiChoicesSchema } from '~/lib/ai/mode'
import { isoDateSchema, monthKeySchema } from '~/lib/dates'
import { categorySchema, SPENDING_CATEGORIES, spendingCategorySchema } from './categories'

// Shared contract for the spending feature. The mock bank API, the server
// functions and the browser all validate with these, so they never drift.

const cents = z.number().int()
const positiveCents = cents.positive().max(100_000_000_00)
const shortId = z.string().min(1).max(48)

/**
 * A card or account movement. `amount` is in cents: negative = money left the
 * account, positive = money came in. Bank transactions carry only the base
 * fields; ones the customer adds also say where they came from and which
 * budget or goal they feed.
 */
export const transactionSchema = z.object({
  id: shortId,
  date: isoDateSchema,
  merchant: z.string().trim().min(1).max(80),
  description: z.string().max(120),
  category: categorySchema,
  amount: cents,
  accountId: shortId,
  /** Bank feed (default), typed in by the customer, or imported from an uploaded statement. */
  source: z.enum(['bank', 'manual', 'statement']).optional(),
  /** The uploaded statement it came from. */
  statementId: shortId.optional(),
  /** Savings or debt goal this transaction moves. */
  goalId: shortId.optional(),
  /** A specific budget this purchase is assigned to, on top of any category budget. */
  budgetId: shortId.optional(),
})
export type Transaction = z.infer<typeof transactionSchema>

export const accountSchema = z.object({
  id: z.string().max(64),
  name: z.string().max(60),
  kind: z.enum(['cheque', 'credit', 'savings']),
  /** Last four digits, already masked by the bank. */
  mask: z.string().regex(/^\d{4}$/),
  /** Current balance in cents (negative on a credit card = amount owed). Statements don't carry one. */
  balance: cents.nullable(),
  /** The bank that holds it, e.g. "ORORA" or "Capitec". */
  institution: z.string().max(40).default('ORORA'),
  /** How ORORA gets its transactions. */
  origin: z.enum(['orora', 'connected', 'statement']).default('orora'),
})
export type Account = z.infer<typeof accountSchema>

/** GET /api/transactions?from&to (mock bank API). */
export const transactionsResponseSchema = z.object({
  transactions: z.array(transactionSchema),
  accounts: z.array(accountSchema),
})

/**
 * A spending limit. A category budget counts every purchase in its category;
 * one without a category (e.g. "Date nights") counts only what's assigned to it.
 * It either resets every month or covers a fixed stretch of dates.
 */
export const budgetSchema = z
  .object({
    id: shortId,
    /** Optional for category budgets, which fall back to the category's name. */
    name: z.string().trim().max(40),
    category: spendingCategorySchema.nullable(),
    limit: positiveCents,
    period: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('monthly') }),
      z
        .object({ kind: z.literal('dates'), from: isoDateSchema, to: isoDateSchema })
        .refine((p) => p.from <= p.to, 'The end date must be on or after the start date'),
    ]),
  })
  .refine((b) => b.name !== '' || b.category !== null, 'Name the budget or pick a category')
export type Budget = z.infer<typeof budgetSchema>
export const budgetsSchema = z.array(budgetSchema).max(60)
export type Budgets = z.infer<typeof budgetsSchema>

/** Budgets were once a plain { category: cents } map; read those as monthly category budgets. */
const legacyBudgetsSchema = z
  .partialRecord(spendingCategorySchema, positiveCents)
  .transform((map): Budgets =>
    SPENDING_CATEGORIES.flatMap((category) => {
      const limit = map[category]
      return limit ? [{ id: `cat-${category}`, name: '', category, limit, period: { kind: 'monthly' as const } }] : []
    }),
  )
export const storedBudgetsSchema = z.union([budgetsSchema, legacyBudgetsSchema])

/**
 * Something to work towards. A savings goal fills up to `target`, starting from
 * what's already put away. A debt goal starts at what's owed (`target`) and
 * works down to zero; spending on a linked account adds to it.
 */
export const goalSchema = z.object({
  id: shortId,
  name: z.string().trim().min(1, 'Give the goal a name').max(40),
  kind: z.enum(['save', 'debt']),
  target: positiveCents,
  /** Savings only: already saved before tracking started. */
  startAmount: cents.min(0),
  dueDate: isoDateSchema.optional(),
  /** Debt only: purchases on this account (from `createdAt`) add to the debt. */
  accountId: shortId.optional(),
  createdAt: isoDateSchema,
})
export type Goal = z.infer<typeof goalSchema>
export const goalsSchema = z.array(goalSchema).max(30)
export type Goals = z.infer<typeof goalsSchema>

/** Transactions the customer added by hand or imported from statements. */
export const manualTransactionsSchema = z.array(transactionSchema).max(20000)

/** An uploaded bank statement, kept so its transactions can be traced and removed together. */
export const statementSchema = z.object({
  id: shortId,
  fileName: z.string().max(200),
  format: z.enum(['csv', 'ofx', 'pdf']),
  institution: z.string().max(40),
  account: accountSchema,
  from: isoDateSchema,
  to: isoDateSchema,
  imported: z.number().int().min(0),
  uploadedAt: z.string().max(40),
})
export type Statement = z.infer<typeof statementSchema>
export const statementsSchema = z.array(statementSchema).max(500)

/**
 * A bank transaction the customer removed from ORORA. Their bank still has it,
 * and every sync brings the bank's whole history back, so this list is what
 * keeps it out of every view. Dropped when the customer stops syncing its
 * account or removes the bank, so connecting again starts fresh. Sealed and
 * backed up like every other setting: the server never opens it.
 */
export const hiddenTransactionSchema = z.object({
  id: shortId,
  accountId: z.string().min(1).max(64),
  date: isoDateSchema,
  hiddenAt: z.string().max(40),
})
export type HiddenTransaction = z.infer<typeof hiddenTransactionSchema>
export const hiddenTransactionsSchema = z.array(hiddenTransactionSchema).max(5000)

/** Transaction id -> category the customer chose instead of the bank's. */
export const overridesSchema = z.record(z.string().max(64), spendingCategorySchema)
export type Overrides = z.infer<typeof overridesSchema>

/** The most transactions that can be counted towards goals this way. */
export const MAX_GOAL_LINKS = 5000

/**
 * Transaction id -> the goal it counts towards. For money that's already in
 * ORORA (a bank transfer, a statement row, something added earlier), so it's
 * counted once instead of being added again by hand. A transaction points at
 * one goal at most; see src/lib/spending/goal-links.ts for what a link counts.
 * Sealed and backed up like every other setting.
 */
export const goalLinksSchema = z
  .record(z.string().min(1).max(64), shortId)
  .refine((links) => Object.keys(links).length <= MAX_GOAL_LINKS, `At most ${MAX_GOAL_LINKS} transactions can count towards goals`)
export type GoalLinks = z.infer<typeof goalLinksSchema>

export const periodSchema = z.enum(['this-month', 'last-month', '3m', '6m', '12m'])
export type Period = z.infer<typeof periodSchema>

/** Account ids look like usr_xxxxxxxx (see the mock db). */
export const userIdSchema = z.string().regex(/^usr_[A-Za-z0-9_-]{1,40}$/)

const base64 = /^[A-Za-z0-9+/]*={0,2}$/

/**
 * Ciphertext as stored in IndexedDB (and, for the customer's own settings, in
 * their account's backup), sealed in the browser with the account's data key
 * (src/lib/crypto/envelope.ts). AES-256-GCM: `iv` is the 12-byte nonce, `ct`
 * is ciphertext followed by the 16-byte auth tag, both base64. The plaintext
 * never touches the browser's storage or the server.
 */
export const envelopeSchema = z.object({
  v: z.literal(2),
  iv: z.string().max(32).regex(base64),
  /** ~1.1 MB of ciphertext: a month of transactions or a settings list is a few KB compressed. */
  ct: z.string().max(1_500_000).regex(base64),
})
export type Envelope = z.infer<typeof envelopeSchema>

export const sealedMonthSchema = z.object({
  month: monthKeySchema,
  count: z.number().int().min(0),
  envelope: envelopeSchema,
})
export type SealedMonth = z.infer<typeof sealedMonthSchema>

export const SETTING_NAMES = ['budgets', 'overrides', 'accounts', 'goals', 'manual', 'statements', 'preferences', 'hidden', 'goalLinks'] as const
export type SettingName = (typeof SETTING_NAMES)[number]

/**
 * Choices that follow the customer from device to device: for now, AI mode
 * (src/lib/ai/mode.ts). Sealed like every other setting, so the server never
 * learns even whether AI is on.
 */
export const accountPreferencesSchema = z.object({ ai: aiChoicesSchema })
export type AccountPreferences = z.infer<typeof accountPreferencesSchema>

/**
 * The customer's own settings, which their account keeps a sealed copy of so
 * they follow them to every device (/api/backup). Bank data and the account
 * list aren't kept: the bank is their source, and each device fetches them.
 */
export const BACKED_UP_SETTINGS = [
  'budgets',
  'goals',
  'overrides',
  'manual',
  'statements',
  'preferences',
  'hidden',
  'goalLinks',
] as const satisfies readonly SettingName[]
export type BackedUpSetting = (typeof BACKED_UP_SETTINGS)[number]
export const backedUpSettingSchema = z.enum(BACKED_UP_SETTINGS)

/** One setting as the backup holds it. Version 0 with no envelope: nothing saved yet. */
export const backupItemSchema = z.object({
  name: backedUpSettingSchema,
  version: z.number().int().min(0),
  envelope: envelopeSchema.nullable(),
})
export type BackupItem = z.infer<typeof backupItemSchema>

/**
 * Items from a server that may know settings this copy of the app doesn't yet:
 * the ones it knows are kept, the rest are left alone, so adding a setting never
 * breaks a tab still running the previous release.
 */
const knownItems = z.array(z.unknown()).transform((list) =>
  list.flatMap((raw) => {
    const item = backupItemSchema.safeParse(raw)
    return item.success ? [item.data] : []
  }),
)

/** GET /api/backup: every setting's version, and the copies that differ from the ones this device has. */
export const backupPullSchema = z.object({
  /** False for the shared demo account, whose changes stay on each device. */
  enabled: z.boolean(),
  /** Keyed by setting name; open-ended on purpose (see knownItems). */
  versions: z.record(z.string(), z.number().int().min(0)),
  items: knownItems,
})

/** PUT /api/backup: saved together or not at all, each from the version it was made from (0 for a first save). */
export const backupSaveSchema = z.object({
  items: z
    .array(z.object({ name: backedUpSettingSchema, baseVersion: z.number().int().min(0).max(1_000_000_000), envelope: envelopeSchema }))
    .min(1)
    .max(BACKED_UP_SETTINGS.length)
    .refine((items) => new Set(items.map((i) => i.name)).size === items.length, 'Each setting at most once'),
})

export const backupSavedSchema = z.object({ versions: z.partialRecord(backedUpSettingSchema, z.number().int().min(1)) })

/** 409 from PUT /api/backup: another device saved first; these are the copies it saved. */
export const backupConflictSchema = z.object({ current: z.array(backupItemSchema) })
