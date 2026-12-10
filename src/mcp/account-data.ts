import type { z } from 'zod'
import { AI_DEFAULTS, type AiChoices } from '~/lib/ai/mode'
import type { User } from '~/lib/auth'
import { bankSourceFor } from '~/lib/bank-source'
import { todayIso, type IsoDate } from '~/lib/dates'
import { DEFAULT_FLAGS, flagsResponseSchema } from '~/lib/flags'
import { buildDashboard, type Dashboard } from '~/lib/spending/insights'
import { historyStart } from '~/lib/spending/periods'
import { visibleBank } from '~/lib/spending/removal'
import {
  accountPreferencesSchema,
  backupPullSchema,
  goalLinksSchema,
  goalsSchema,
  hiddenTransactionsSchema,
  manualTransactionsSchema,
  overridesSchema,
  statementsSchema,
  storedBudgetsSchema,
  transactionsResponseSchema,
  type Account,
  type BackedUpSetting,
  type BackupItem,
  type Period,
  type Transaction,
} from '~/lib/spending/schema'
import { openSetting, VaultUnreadableError } from '~/lib/spending/sealed'
import { bankStatement } from '~/mocks/bank'
import { ororaRequest, type OpenSession } from './session'

// What the browser holds after a sync, gathered here instead: the bank's transactions and the opened backup.

export type AccountData = {
  user: User
  asOf: IsoDate
  historyFrom: IsoDate
  bankTransactions: Transaction[]
  bankAccounts: Account[]
  settings: Awaited<ReturnType<typeof openSettings>>['settings']
  ai: AiChoices
  /** False for the demo account, whose budgets and goals stay on each device. */
  backedUp: boolean
  /** Settings that wouldn't open (tampered with) and were left out. */
  lost: BackedUpSetting[]
}

/** One setting that won't open is set aside, as in the browser, rather than failing every answer. */
async function openSettings(userId: string, items: BackupItem[]) {
  const envelopes = new Map(items.map((item) => [item.name, item.envelope ?? undefined]))
  const lost: BackedUpSetting[] = []
  const read = async <T,>(name: BackedUpSetting, schema: z.ZodType<T>, fallback: T): Promise<T> => {
    try {
      return await openSetting(userId, name, envelopes.get(name), schema, fallback)
    } catch (error) {
      if (!(error instanceof VaultUnreadableError)) throw error
      lost.push(name)
      return fallback
    }
  }
  const [budgets, goals, overrides, manual, statements, hidden, goalLinks, preferences] = await Promise.all([
    read('budgets', storedBudgetsSchema, []),
    read('goals', goalsSchema, []),
    read('overrides', overridesSchema, {}),
    read('manual', manualTransactionsSchema, []),
    read('statements', statementsSchema, []),
    read('hidden', hiddenTransactionsSchema, []),
    read('goalLinks', goalLinksSchema, {}),
    read('preferences', accountPreferencesSchema, { ai: AI_DEFAULTS }),
  ])
  return { settings: { budgets, goals, overrides, manual, statements, hidden, goalLinks }, ai: preferences.ai, lost }
}

/** Needs the keyring unlocked for this account (openSession does it). */
export async function loadAccountData({ origin, cookie, user }: OpenSession, asOf: IsoDate = todayIso()): Promise<AccountData> {
  const get = async (path: string) => (await ororaRequest(origin, path, { cookie })).body
  const historyFrom = historyStart(asOf)
  const [flagsBody, backupBody] = await Promise.all([get('/api/flags'), get('/api/backup')])
  const { flags } = flagsResponseSchema.parse(flagsBody)
  // The same choice the browser makes; the simulated bank is deterministic, so Node makes the same history.
  const source = bankSourceFor(user, { 'live-bank': flags['live-bank'] ?? DEFAULT_FLAGS['live-bank'] }, true)
  const bank =
    source === 'live'
      ? transactionsResponseSchema.parse(await get(`/api/bank/transactions?from=${historyFrom}&to=${asOf}`))
      : bankStatement(user, historyFrom, asOf, asOf)
  const backup = backupPullSchema.parse(backupBody)
  const opened = await openSettings(user.id, backup.items)
  return {
    user,
    asOf,
    historyFrom,
    bankTransactions: bank.transactions,
    bankAccounts: bank.accounts,
    settings: opened.settings,
    ai: opened.ai,
    backedUp: backup.enabled,
    lost: opened.lost,
  }
}

/** As loadDashboard builds it in the browser. */
export function accountDashboard(data: AccountData, period: Period): Dashboard {
  const { settings } = data
  // Accounts known only from uploaded statements join the bank's own list.
  const accounts = [...data.bankAccounts]
  for (const statement of settings.statements) if (!accounts.some((account) => account.id === statement.account.id)) accounts.push(statement.account)
  return buildDashboard({
    period,
    asOf: data.asOf,
    historyFrom: data.historyFrom,
    transactions: [...visibleBank(data.bankTransactions, settings.hidden), ...settings.manual],
    budgets: settings.budgets,
    goals: settings.goals,
    overrides: settings.overrides,
    accounts,
    statements: settings.statements,
    hidden: settings.hidden,
    goalLinks: settings.goalLinks,
  })
}
