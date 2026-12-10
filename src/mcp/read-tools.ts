import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { accountsAndStatements, budgetsAndGoals, findTransactions, planDebtPayoff, recurringPayments, safeToSpend, spendingSummary } from '~/lib/ai/answers'
import {
  findTransactionsTool,
  getBudgetsAndGoalsTool,
  getRecurringPaymentsTool,
  getSafeToSpendTool,
  getSpendingSummaryTool,
  planDebtPayoffTool,
} from '~/lib/ai/tools'
import type { Dashboard } from '~/lib/spending/insights'
import type { Period } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { accountDashboard, type AccountData } from './account-data'
import { OroraRequestError, SignedOutError } from './session'

// Ask ORORA's reading tools, with the same descriptions and answers. Nothing here can change anything.

export type AccountSource = () => Promise<AccountData>

const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

const getAccountsTool = {
  name: 'get_accounts',
  description:
    "The customer's accounts (id, name, kind, last four digits, bank, balance in rand) and the statements they uploaded (id, file name, account, dates, rows).",
  inputSchema: z.object({}),
}

type ReadTool<S extends z.ZodObject> = { name: string; description: string; inputSchema: S }

const text = (value: string) => ({ type: 'text' as const, text: value })

function failure(error: unknown): CallToolResult {
  const known = error instanceof SignedOutError || error instanceof OroraRequestError
  if (!known) console.error('[orora-mcp]', error)
  return { isError: true, content: [text(known ? error.message : messages.error_generic())] }
}

export function registerReadTools(server: McpServer, account: AccountSource) {
  const built = new WeakMap<AccountData, Map<Period, Dashboard>>()
  function dashboard(data: AccountData, period: Period) {
    let periods = built.get(data)
    if (!periods) built.set(data, (periods = new Map()))
    let found = periods.get(period)
    if (!found) periods.set(period, (found = accountDashboard(data, period)))
    return found
  }

  function register<S extends z.ZodObject>(tool: ReadTool<S>, answer: (input: z.infer<S>, data: AccountData) => unknown) {
    // Widened so the SDK's types can follow; the schema still checks every input.
    const inputSchema: z.ZodObject = tool.inputSchema
    server.registerTool(tool.name, { description: tool.description, inputSchema, annotations: READ_ONLY }, async (input): Promise<CallToolResult> => {
      try {
        const data = await account()
        // The customer's own switch for AI in ORORA covers agents too.
        if (!data.ai.on) return { isError: true, content: [text(messages.mcp_ai_off())] }
        const content = [text(JSON.stringify(answer(input as z.infer<S>, data)))]
        if (!data.backedUp) content.push(text(messages.mcp_not_backed_up()))
        if (data.lost.length) content.push(text(messages.mcp_settings_lost({ settings: data.lost.join(', ') })))
        return { content }
      } catch (error) {
        return failure(error)
      }
    })
  }

  register(getSpendingSummaryTool, ({ period }, data) => spendingSummary(dashboard(data, period)))
  register(getBudgetsAndGoalsTool, (_input, data) => budgetsAndGoals(dashboard(data, 'this-month')))
  register(getRecurringPaymentsTool, (_input, data) => recurringPayments(dashboard(data, 'this-month')))
  register(findTransactionsTool, (query, data) => {
    const year = dashboard(data, '12m')
    return findTransactions(year.transactions, year.accounts, query, year.goals)
  })
  register(getAccountsTool, (_input, data) => accountsAndStatements(dashboard(data, 'this-month')))
  register(getSafeToSpendTool, (input, data) => safeToSpend(dashboard(data, 'this-month'), input))
  register(planDebtPayoffTool, (input, data) => planDebtPayoff(dashboard(data, 'this-month'), input))
}
