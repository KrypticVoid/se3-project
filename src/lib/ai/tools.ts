import { toolDefinition } from '@tanstack/ai'
import { z } from 'zod'
import { CATEGORIES, SPENDING_CATEGORIES } from '~/lib/spending/categories'

/*
 * The tools Ask ORORA's model can call. The server and the browser both import
 * these definitions; only the browser implements them (src/components/ai), because
 * the customer's data is decrypted only there. The server hands the model the
 * definitions, the browser runs the call on the data it holds, and only the
 * answer to that one call travels back through the server to the model.
 *
 * The read tools return small, already-summarised results, never the whole
 * history. The two tools that change something wait for the customer to
 * approve them in the chat first.
 */

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

const periodInput = z
  .enum(['this-month', 'last-month', '3m', '6m', '12m'])
  .describe(
    'this-month: the 1st of this month to today, compared with the same days last month. last-month: the whole of last month. 3m, 6m, 12m: that many whole months up to the end of last month.',
  )

export const spendingSummaryTool = toolDefinition({
  name: 'get_spending_summary',
  description:
    'Spending for a period: totals (spent, income, daily average, purchases) with the change from the period before, spending by category, the top merchants, the notes the app shows, and the last 12 months month by month. Start here for most questions.',
  inputSchema: z.object({ period: periodInput }),
})

export const plansTool = toolDefinition({
  name: 'get_budgets_and_goals',
  description:
    "The customer's budgets (limit, spent so far, projected by the end, days left, status) and savings or debt goals (target, progress, what's needed a month), plus this month's spending in every category and suggested budget limits based on the last three months.",
  inputSchema: z.object({}),
})

export const recurringTool = toolDefinition({
  name: 'get_recurring_payments',
  description:
    'Subscriptions and bills that repeat: amount, when the next one is due, price changes, the monthly total, and recurring payments that have stopped.',
  inputSchema: z.object({}),
})

export const findTransactionsTool = toolDefinition({
  name: 'find_transactions',
  description:
    'Search transactions from the last 12 months and this month. Returns the matches (newest first, or largest first) with their total and count. Amounts are negative for money out.',
  inputSchema: z.object({
    text: z.string().max(60).optional().describe('Words to find in the merchant name or description, e.g. "uber" or "woolworths".'),
    category: z.enum(CATEGORIES).optional(),
    from: date.optional().describe('First date, YYYY-MM-DD.'),
    to: date.optional().describe('Last date, YYYY-MM-DD.'),
    direction: z.enum(['out', 'in', 'any']).optional().describe('Money out (default), money in, or both.'),
    sort: z.enum(['newest', 'largest']).optional(),
    limit: z.number().int().min(1).max(40).optional().describe('How many to list, 15 by default. The total and count always cover every match.'),
  }),
})

const savedOutput = z.object({ saved: z.boolean(), summary: z.string() })

export const createBudgetTool = toolDefinition({
  name: 'create_budget',
  description:
    'Set a monthly budget for a spending category, or change the limit of the one it already has. The customer sees the proposal and approves or declines it before anything changes. Only use it when the customer asks for a budget or agrees to one you suggested.',
  inputSchema: z.object({
    category: z.enum(SPENDING_CATEGORIES),
    monthlyLimit: z.number().positive().max(1_000_000).describe('The limit in rand, a round figure.'),
  }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const createGoalTool = toolDefinition({
  name: 'create_savings_goal',
  description:
    'Start a savings goal. The customer sees the proposal and approves or declines it before anything changes. Only use it when the customer asks for a goal or agrees to one you suggested.',
  inputSchema: z.object({
    name: z.string().min(1).max(40).describe('Short and plain, e.g. "Emergency fund" or "Cape Town trip".'),
    target: z.number().positive().max(10_000_000).describe('The amount to reach, in rand.'),
    alreadySaved: z.number().min(0).max(10_000_000).optional().describe('Money already put away for it, in rand.'),
    dueDate: date.optional().describe('When to reach it by, YYYY-MM-DD, if the customer has a date in mind.'),
  }),
  outputSchema: savedOutput,
  needsApproval: true,
})

/** Every tool, in a fixed order (it's part of the cached prompt). */
export const CHAT_TOOLS = [
  spendingSummaryTool,
  plansTool,
  recurringTool,
  findTransactionsTool,
  createBudgetTool,
  createGoalTool,
] as const

export type ChatToolName = (typeof CHAT_TOOLS)[number]['name']
