import { z } from 'zod'
import { aiChoicesSchema } from '~/lib/ai/mode'
import { isoDateSchema, monthKeySchema } from '~/lib/dates'
import { categorySchema, SPENDING_CATEGORIES, spendingCategorySchema } from './categories'
import { MAX_INTEREST_RATE } from './interest'

const cents = z.number().int()
const positiveCents = cents.positive().max(100_000_000_00)
const shortId = z.string().min(1).max(48)

/** `amount` is cents, negative for money out. Bank transactions carry only the base fields. */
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

/** A category budget counts the whole category; one without counts only what's assigned to it. */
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

/** Savings fill up to `target`; a debt starts at `target` owed and works down to zero. */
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
  /** Debt only: yearly, in percent. */
  interestRate: z.number().min(0).max(MAX_INTEREST_RATE).optional(),
  /** Debt only: the planned monthly payment. */
  repayment: positiveCents.optional(),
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

// Every sync brings the bank's whole history back, so this keeps removed transactions out.
// Dropped with their account or bank, so connecting again starts fresh.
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

/** Money already in ORORA counted towards a goal, so it isn't added again by hand. */
export const goalLinksSchema = z
  .record(z.string().min(1).max(64), shortId)
  .refine((links) => Object.keys(links).length <= MAX_GOAL_LINKS, `At most ${MAX_GOAL_LINKS} transactions can count towards goals`)
export type GoalLinks = z.infer<typeof goalLinksSchema>

export const periodSchema = z.enum(['this-month', 'last-month', '3m', '6m', '12m'])
export type Period = z.infer<typeof periodSchema>

/** Account ids look like usr_xxxxxxxx (see the mock db). */
export const userIdSchema = z.string().regex(/^usr_[A-Za-z0-9_-]{1,40}$/)

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/

/** ~1.1 MB of ciphertext: a month of transactions or a settings list is a few KB compressed. */
export const MAX_CIPHERTEXT_CHARS = 1_500_000

/**
 * AES-256-GCM: `iv` is the 12-byte nonce, `ct` the ciphertext and 16-byte tag, both base64.
 * Version 3 pads the compressed record before sealing it (src/lib/crypto/envelope.ts); version 2,
 * from before padding, still opens.
 */
export const envelopeSchema = z.object({
  v: z.literal([2, 3]),
  iv: z.string().max(32).regex(BASE64),
  ct: z.string().max(MAX_CIPHERTEXT_CHARS).regex(BASE64),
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

/** Sealed like every setting, so the server never learns even whether AI is on. */
export const accountPreferencesSchema = z.object({ ai: aiChoicesSchema })
export type AccountPreferences = z.infer<typeof accountPreferencesSchema>

/** Bank data and the account list aren't backed up: the bank is their source. */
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

// Unknown settings from a newer server are skipped, so adding one never breaks an older tab.
const knownItems = z.array(z.unknown()).transform((list) =>
  list.flatMap((raw) => {
    const item = backupItemSchema.safeParse(raw)
    return item.success ? [item.data] : []
  }),
)

/** GET /api/backup: every setting's version, and the copies that differ from this device's. */
export const backupPullSchema = z.object({
  /** False for the shared demo account, whose changes stay on each device. */
  enabled: z.boolean(),
  /** Keyed by setting name; open-ended on purpose (see knownItems). */
  versions: z.record(z.string(), z.number().int().min(0)),
  items: knownItems,
})

/** PUT /api/backup: all or nothing, each from the version it was made from (0 for a first save). */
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
