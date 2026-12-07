import { toolDefinition } from '@tanstack/ai'
import { z } from 'zod'
import { isoDateSchema } from '~/lib/dates'
import { CATEGORIES, SPENDING_CATEGORIES } from '~/lib/spending/categories'
import { MAX_INTEREST_RATE } from '~/lib/spending/interest'

// Only the browser can decrypt the data, so it runs every tool; changing ones wait for a yes.

const date = isoDateSchema
const id = z.string().min(1).max(64)
const rands = (max: number) => z.number().positive().max(max)

const PERIODS = ['this-month', 'last-month', '3m', '6m', '12m'] as const

const periodInput = z
  .enum(PERIODS)
  .describe(
    'this-month: the 1st of this month to today, compared with the same days last month. last-month: the whole of last month. 3m, 6m, 12m: that many months counting this one, from the 1st of the earliest month to today, compared with the same days before.',
  )

/* ----------------------------------------------------------------- reading */

export const getSpendingSummaryTool = toolDefinition({
  name: 'get_spending_summary',
  description:
    'Spending for a period: totals (spent, income, daily average, purchases) with the change from the period before, spending by category, the top merchants, the notes the app shows, and the last 12 months month by month. Start here for most questions.',
  inputSchema: z.object({ period: periodInput }),
})

export const getBudgetsAndGoalsTool = toolDefinition({
  name: 'get_budgets_and_goals',
  description:
    "The customer's budgets (id, limit, spent so far, projected by the end, days left, status) and savings or debt goals (id, target, progress, what's needed a month, and for debts their interest rate, interest a month and payoff), plus this month's spending in every category and suggested budget limits based on the last three months.",
  inputSchema: z.object({}),
})

export const getRecurringPaymentsTool = toolDefinition({
  name: 'get_recurring_payments',
  description:
    'Subscriptions and bills that repeat: amount, when the next one is due, price changes, the monthly total, and recurring payments that have stopped.',
  inputSchema: z.object({}),
})

export const findTransactionsTool = toolDefinition({
  name: 'find_transactions',
  description:
    'Search transactions from the last 12 months. Returns the matches (newest first, or largest first) with their id, where they came from, their total and count. Amounts are negative for money out. Use the ids to change, remove or link them.',
  inputSchema: z.object({
    text: z.string().max(60).optional().describe('Words to find in the merchant name or description, e.g. "uber" or "woolworths".'),
    category: z.enum(CATEGORIES).optional(),
    from: date.optional().describe('First date, YYYY-MM-DD.'),
    to: date.optional().describe('Last date, YYYY-MM-DD.'),
    direction: z.enum(['out', 'in', 'any']).optional().describe('Money out (default), money in, or both.'),
    sort: z.enum(['newest', 'largest']).optional(),
    limit: z.number().int().min(1).max(50).optional().describe('How many to list, 15 by default. The total and count always cover every match.'),
  }),
})

export const getAccountsAndSettingsTool = toolDefinition({
  name: 'get_accounts_and_settings',
  description:
    "The customer's accounts (id, kind, balance), uploaded statements (id, dates, rows) and the app's settings (theme, the period pages open on, ORORA's read, AI statement sorting, the N shortcut). Use the ids here in other tools.",
  inputSchema: z.object({}),
})

export const getSafeToSpendTool = toolDefinition({
  name: 'get_safe_to_spend',
  description:
    "What's safe to spend until payday: the everyday account's balance less the debit orders still due before the next salary (or the month's end without one), and per day. Give an amount, and its category if known, to check whether a purchase fits, including the budget it would count against.",
  inputSchema: z.object({
    amount: rands(10_000_000).optional().describe('A purchase to check, in rand.'),
    category: z.enum(SPENDING_CATEGORIES).optional(),
  }),
})

export const planDebtPayoffTool = toolDefinition({
  name: 'plan_debt_payoff',
  description:
    "Interest worked out exactly: what a debt costs a month, when it clears at a payment, how much sooner and cheaper it clears paying more each month or a once-off amount, and the payment that clears it by a date. With goalId it uses that debt goal's balance, rate and payment; without one it uses the figures given; with nothing at all it lists every debt goal, highest interest rate first. Always use this rather than working out interest yourself.",
  inputSchema: z.object({
    goalId: id.optional(),
    owed: rands(100_000_000).optional().describe('In rand, for a debt not tracked in the app.'),
    interestRate: z.number().min(0).max(MAX_INTEREST_RATE).optional().describe('Yearly, in percent.'),
    monthlyPayment: rands(10_000_000).optional().describe("In rand. Defaults to the goal's planned repayment, else its recent pace."),
    extraPerMonth: rands(10_000_000).optional().describe('Paid on top each month, in rand.'),
    lumpSum: rands(100_000_000).optional().describe('Paid once, now, in rand.'),
    clearBy: date.optional().describe('A date after today to clear it by: adds the monthly payment that takes.'),
  }),
})

/* -------------------------------------------- changing (after a yes on screen) */

const savedOutput = z.object({ saved: z.boolean(), summary: z.string() })
const ASKS_FIRST = 'The customer sees exactly what will change and approves or declines it first; they can undo it afterwards.'

export const saveBudgetTool = toolDefinition({
  name: 'save_budget',
  description: `Create a budget or change one. A category gives a monthly budget for that category; a name without a category gives one that counts only purchases assigned to it; from and to make it run between dates (a trip). With budgetId it changes that budget, keeping whatever isn't given. A category that already has a monthly budget gets that one changed. ${ASKS_FIRST}`,
  inputSchema: z.object({
    budgetId: id.optional(),
    category: z.enum(SPENDING_CATEGORIES).optional(),
    name: z.string().max(40).optional(),
    limit: rands(1_000_000).optional().describe('In rand, a round figure. Needed for a new budget.'),
    from: date.optional(),
    to: date.optional(),
  }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const deleteBudgetTool = toolDefinition({
  name: 'delete_budget',
  description: `Delete a budget. Its purchases stay. ${ASKS_FIRST}`,
  inputSchema: z.object({ budgetId: id }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const saveGoalTool = toolDefinition({
  name: 'save_goal',
  description: `Start a savings goal or a debt to pay off, or change one. A debt can carry its yearly interest rate and planned monthly repayment, and a credit card account whose new purchases add to it. With goalId it changes that goal, keeping whatever isn't given. ${ASKS_FIRST}`,
  inputSchema: z.object({
    goalId: id.optional(),
    kind: z.enum(['save', 'debt']).optional().describe('Needed for a new goal.'),
    name: z.string().min(1).max(40).optional().describe('Short and plain, e.g. "Emergency fund" or "Car loan". Needed for a new goal.'),
    target: rands(10_000_000).optional().describe('Savings: the amount to reach. Debt: what is owed right now. In rand; needed for a new goal.'),
    alreadySaved: z.number().min(0).max(10_000_000).optional().describe('Savings only: put away already, in rand.'),
    dueDate: date.optional().describe('When to reach it or clear it by.'),
    removeDueDate: z.boolean().optional(),
    interestRate: z.number().min(0).max(MAX_INTEREST_RATE).optional().describe('Debt only: yearly, in percent.'),
    monthlyRepayment: rands(10_000_000).optional().describe('Debt only: what they mean to pay a month, in rand.'),
    cardAccountId: id.optional().describe('Debt only: a credit card account id from get_accounts_and_settings.'),
  }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const deleteGoalTool = toolDefinition({
  name: 'delete_goal',
  description: `Delete a goal. Its transactions stay. ${ASKS_FIRST}`,
  inputSchema: z.object({ goalId: id }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const addTransactionTool = toolDefinition({
  name: 'add_transaction',
  description: `Add a transaction by hand, as the Add button does: money spent, money received, money put into a savings goal, or a payment towards a debt goal (the last two need goalId). Check find_transactions first when it may already be there from the bank: then count that one towards the goal instead. ${ASKS_FIRST}`,
  inputSchema: z.object({
    type: z.enum(['spent', 'received', 'saved', 'paid_debt']),
    amount: rands(100_000_000).describe('In rand.'),
    merchant: z.string().max(80).optional().describe('Where, e.g. "Woolworths"; or who paid, for money received.'),
    category: z.enum(SPENDING_CATEGORIES).optional().describe('For money spent; left out, it comes from the merchant’s past purchases.'),
    date: date.optional().describe('Today if left out.'),
    accountId: id.optional().describe('From get_accounts_and_settings; the everyday account if left out.'),
    goalId: id.optional(),
    note: z.string().max(120).optional(),
  }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const recategorizeTransactionsTool = toolDefinition({
  name: 'recategorize_transactions',
  description: `Move purchases (money out) to another category, by their ids from find_transactions; "bank" puts them back in the bank's own category. Up to 50 at a time. ${ASKS_FIRST}`,
  inputSchema: z.object({
    transactionIds: z.array(id).min(1).max(50),
    category: z.enum([...SPENDING_CATEGORIES, 'bank']),
  }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const removeTransactionsTool = toolDefinition({
  name: 'remove_transactions',
  description: `Remove transactions from ORORA by their ids from find_transactions, up to 50 at a time. Ones the customer added or imported are deleted; bank ones are left out of ORORA, though the bank keeps them. ${ASKS_FIRST}`,
  inputSchema: z.object({ transactionIds: z.array(id).min(1).max(50) }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const countTowardsGoalTool = toolDefinition({
  name: 'count_towards_goal',
  description: `Count a transaction already in ORORA (a bank transfer to savings, a card repayment) towards a savings or debt goal, so it isn't added again; goalId null stops it counting. ${ASKS_FIRST}`,
  inputSchema: z.object({ transactionId: id, goalId: id.nullable() }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const removeStatementTool = toolDefinition({
  name: 'remove_statement',
  description: `Remove an uploaded statement and every transaction imported from it, by its id from get_accounts_and_settings. ${ASKS_FIRST}`,
  inputSchema: z.object({ statementId: id }),
  outputSchema: savedOutput,
  needsApproval: true,
})

export const changeSettingsTool = toolDefinition({
  name: 'change_settings',
  description: `Change how the app looks and behaves on this device: the theme, the period pages open on, ORORA's read on the overview, sorting statement lines with AI, and the N shortcut for adding. ${ASKS_FIRST}`,
  inputSchema: z.object({
    theme: z.enum(['light', 'dark', 'system']).optional(),
    defaultPeriod: z.enum(PERIODS).optional(),
    overviewRead: z.boolean().optional().describe("ORORA's read at the top of the overview's notes."),
    sortStatementsWithAi: z.boolean().optional(),
    addShortcut: z.boolean().optional(),
  }),
  outputSchema: savedOutput,
  needsApproval: true,
})

/* ------------------------------------------------- going somewhere (no yes needed) */

export const openPageTool = toolDefinition({
  name: 'open_page',
  description:
    'Take the customer to a page of the app, optionally filtered, or open the Add form, Connect a bank or Upload a statement. Use it when they ask to see or go somewhere, and for what only they can do themselves (connecting a bank, choosing a statement file, changing their name or password, exporting or deleting their data): open the page, then say what to press.',
  inputSchema: z.object({
    page: z.enum(['overview', 'transactions', 'budgets', 'goals', 'accounts', 'profile', 'add_transaction', 'connect_bank', 'upload_statement']),
    period: z.enum(PERIODS).optional(),
    search: z.string().max(80).optional().describe('Transactions: words to filter by.'),
    category: z.enum(CATEGORIES).optional().describe('Transactions: a category to filter by.'),
    itemId: id.optional().describe('Budgets or goals: the one to show.'),
    profileSection: z.enum(['details', 'ai', 'appearance', 'security', 'data']).optional(),
  }),
  outputSchema: z.object({ opened: z.string() }),
})

export const refreshBankTool = toolDefinition({
  name: 'refresh_bank',
  description: "Fetch the latest from the customer's connected banks now, as the refresh button does.",
  inputSchema: z.object({}),
  outputSchema: savedOutput,
})

/** Every tool, in a fixed order (it's part of the cached prompt). */
export const CHAT_TOOLS = [
  getSpendingSummaryTool,
  getBudgetsAndGoalsTool,
  getRecurringPaymentsTool,
  findTransactionsTool,
  getAccountsAndSettingsTool,
  getSafeToSpendTool,
  planDebtPayoffTool,
  saveBudgetTool,
  deleteBudgetTool,
  saveGoalTool,
  deleteGoalTool,
  addTransactionTool,
  recategorizeTransactionsTool,
  removeTransactionsTool,
  countTowardsGoalTool,
  removeStatementTool,
  changeSettingsTool,
  openPageTool,
  refreshBankTool,
] as const

export type GetSafeToSpendInput = z.infer<typeof getSafeToSpendTool.inputSchema>
export type SaveBudgetInput = z.infer<typeof saveBudgetTool.inputSchema>
export type SaveGoalInput = z.infer<typeof saveGoalTool.inputSchema>
export type AddTransactionInput = z.infer<typeof addTransactionTool.inputSchema>
export type RecategorizeTransactionsInput = z.infer<typeof recategorizeTransactionsTool.inputSchema>
export type ChangeSettingsInput = z.infer<typeof changeSettingsTool.inputSchema>
export type CountTowardsGoalInput = z.infer<typeof countTowardsGoalTool.inputSchema>
export type OpenPageInput = z.infer<typeof openPageTool.inputSchema>
export type PlanDebtPayoffInput = z.infer<typeof planDebtPayoffTool.inputSchema>
