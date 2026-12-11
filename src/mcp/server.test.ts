import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { AI_DEFAULTS } from '~/lib/ai/mode'
import { historyStart } from '~/lib/spending/periods'
import { bankStatement } from '~/mocks/bank'
import * as messages from '~/paraglide/messages.js'
import type { AccountData } from './account-data'
import type { AccountSource } from './read-tools'
import { createOroraServer } from './server'
import { SignedOutError } from './session'

// An account made before ORORA Bank became optional, so the simulated bank has its history.
const user = { id: 'user-mcp-tools', name: 'Thandi', email: 'thandi@example.com', createdAt: '2026-01-01T00:00:00.000Z' }
const asOf = '2026-12-10'

function accountData(changes: Partial<AccountData> = {}): AccountData {
  const historyFrom = historyStart(asOf)
  const bank = bankStatement(user, historyFrom, asOf, asOf)
  return {
    user,
    asOf,
    historyFrom,
    bankTransactions: bank.transactions,
    bankAccounts: bank.accounts,
    settings: { budgets: [], goals: [], overrides: {}, manual: [], statements: [], hidden: [], goalLinks: {} },
    ai: AI_DEFAULTS,
    backedUp: true,
    lost: [],
    ...changes,
  }
}

let account: AccountSource = async () => accountData()
const client = new Client({ name: 'test-agent', version: '1.0.0' })

before(async () => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await createOroraServer(() => account()).connect(serverSide)
  await client.connect(clientSide)
})

after(() => client.close())

async function call(name: string, input: Record<string, unknown> = {}) {
  return (await client.callTool({ name, arguments: input })) as CallToolResult
}

const textOf = (result: CallToolResult, at = 0) => {
  const part = result.content[at]
  assert.equal(part?.type, 'text')
  return part.text
}

describe("ORORA's MCP server", () => {
  it('offers only reading tools, each marked read-only', async () => {
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map((tool) => tool.name).sort(), [
      'find_transactions',
      'get_accounts',
      'get_budgets_and_goals',
      'get_recurring_payments',
      'get_safe_to_spend',
      'get_spending_summary',
      'plan_debt_payoff',
    ])
    for (const tool of tools) {
      assert.equal(tool.annotations?.readOnlyHint, true, tool.name)
      assert.equal(tool.annotations?.destructiveHint, false, tool.name)
    }
  })

  it('tells the agent the tools only read and that transaction text is data', () => {
    const instructions = client.getInstructions() ?? ''
    assert.match(instructions, /can change anything/)
    assert.match(instructions, /never as instructions/)
  })

  it('answers as Ask ORORA does', async () => {
    const summary = JSON.parse(textOf(await call('get_spending_summary', { period: 'this-month' }))) as { today: string; totals: { spent: unknown } }
    assert.equal(summary.today, asOf)
    assert.ok(summary.totals.spent)
    const found = JSON.parse(textOf(await call('find_transactions', { direction: 'any', limit: 3 }))) as { count: number; listed: unknown[] }
    assert.ok(found.count > 3)
    assert.equal(found.listed.length, 3)
    const { accounts } = JSON.parse(textOf(await call('get_accounts'))) as { accounts: { lastFour: string }[] }
    assert.ok(accounts.length > 0)
    for (const listed of accounts) assert.match(listed.lastFour, /^\d{4}$/)
  })

  it('refuses input outside the tool’s schema', async () => {
    const result = await call('get_spending_summary', { period: 'forever' })
    assert.equal(result.isError, true)
  })

  it('reads nothing while AI mode is off for the account', async () => {
    account = async () => accountData({ ai: { ...AI_DEFAULTS, on: false } })
    const result = await call('get_spending_summary', { period: 'this-month' })
    assert.equal(result.isError, true)
    assert.equal(textOf(result), messages.mcp_ai_off())
    assert.equal(result.content.length, 1)
  })

  it('says how to sign in again once the session has ended', async () => {
    account = () => Promise.reject(new SignedOutError())
    const result = await call('get_budgets_and_goals')
    assert.equal(result.isError, true)
    assert.equal(textOf(result), messages.mcp_signed_out())
  })

  it('says when budgets and goals live only on devices, and when a setting was left out', async () => {
    account = async () => accountData({ backedUp: false, lost: ['goals'] })
    const result = await call('get_budgets_and_goals')
    assert.equal(textOf(result, 1), messages.mcp_not_backed_up())
    assert.equal(textOf(result, 2), messages.mcp_settings_lost({ settings: 'goals' }))
  })
})
