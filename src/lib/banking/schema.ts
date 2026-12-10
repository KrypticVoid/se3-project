import { z } from 'zod'
import { isoDateSchema } from '~/lib/dates'
import { accountSchema, transactionSchema } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'

export const institutionSchema = z.object({
  id: z.string().max(32),
  name: z.string().max(40),
  /** Two letters for the avatar; no logos, so no one's branding is borrowed. */
  initials: z.string().max(3),
})
export type Institution = z.infer<typeof institutionSchema>

export const connectionStatusSchema = z.enum(['pending', 'active', 'expired', 'revoked'])

/** Read-only access approved on the bank's side, so ORORA never sees the banking password. */
export const connectionSchema = z.object({
  id: z.string().max(48),
  institutionId: z.string().max(32),
  institutionName: z.string().max(40),
  status: connectionStatusSchema,
  createdAt: z.string(),
  consentExpiresAt: z.string(),
  lastSyncedAt: z.string().nullable(),
  /** Accounts the bank offered once approved. */
  available: z.array(accountSchema),
  /** The ones the customer chose to bring into ORORA. */
  linkedAccountIds: z.array(z.string().max(64)),
})
export type Connection = z.infer<typeof connectionSchema>

/** Connected like any other bank, so it can be narrowed or removed: ORORA works with no bank. */
export const ORORA_INSTITUTION: Institution = { id: 'orora', name: 'ORORA Bank', initials: 'OR' }
export const ORORA_CONNECTION_ID = 'con_orora'
export const isOrora = (connection: Pick<Connection, 'institutionId'>) => connection.institutionId === ORORA_INSTITUTION.id

export const institutionsResponseSchema = z.object({ institutions: z.array(institutionSchema) })
export const connectionsResponseSchema = z.object({ connections: z.array(connectionSchema) })
export const connectionResponseSchema = z.object({ connection: connectionSchema })

/** What the customer may share, shown on the consent step. */
export const CONSENT_SCOPES = [messages.banking_consent_scope_accounts, messages.banking_consent_scope_transactions] as const

export const CONSENT_DAYS = 90

/** A statement the mock service has read and turned into rows for review. */
export const parsedStatementSchema = z.object({
  fileName: z.string().max(200),
  format: z.enum(['csv', 'ofx', 'pdf']),
  institution: z.string().max(40),
  accountName: z.string().max(60),
  mask: z.string().regex(/^\d{4}$/),
  from: isoDateSchema,
  to: isoDateSchema,
  rows: z.array(
    z.object({
      date: isoDateSchema,
      description: z.string().max(120),
      /** Cents: negative = money out. */
      amount: z.number().int(),
    }),
  ),
  /** Lines that couldn't be read, or anything the customer should double-check. */
  warnings: z.array(z.string().max(200)).max(50),
})
export type ParsedStatement = z.infer<typeof parsedStatementSchema>

export const STATEMENT_MAX_BYTES = 5 * 1024 * 1024
export const STATEMENT_ACCEPT = '.csv,.ofx,.qfx,.pdf,text/csv,application/pdf'

/** Re-exported for the import step, which stores rows as ordinary transactions. */
export { transactionSchema }
