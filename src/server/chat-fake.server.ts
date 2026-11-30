import '@tanstack/react-start/server-only'
import type { AnyTextAdapter, ModelMessage } from '@tanstack/ai'
import { fakeText } from '@tanstack/ai/testing'

/*
 * A stand-in for Claude in development (ORORA_AI_FAKE=true, never in a
 * production build): it follows the same steps as the real model, using the
 * same tools, so the chat can be tried and tested with no API key and no
 * cost. It asks the browser for data, then answers from what came back.
 */

type Message = ModelMessage & { toolCalls?: Array<{ function: { name: string } }> }

const textOf = (m: Message | undefined) =>
  typeof m?.content === 'string' ? m.content : Array.isArray(m?.content) ? m.content.map((p) => ('content' in p ? String(p.content) : '')).join('') : ''

const money = (rand: number) => `R ${Math.round(rand).toLocaleString('en-ZA').replace(/,/g, ' ')}`

function answer(messages: Message[]) {
  const lastUser = messages.map((m) => m.role).lastIndexOf('user')
  const question = textOf(messages[lastUser]).toLowerCase()
  const results = messages.slice(lastUser + 1).filter((m) => m.role === 'tool')
  const result = results.at(-1)

  if (!result) {
    if (/\b(set|make|create|add)\b.*\bbudget\b/.test(question)) return { toolCalls: [{ name: 'create_budget', input: { category: 'dining', monthlyLimit: 2500 } }] }
    if (/subscription|recurring/.test(question)) return { toolCalls: [{ name: 'get_recurring_payments', input: {} }] }
    return { toolCalls: [{ name: 'get_spending_summary', input: { period: 'this-month' } }] }
  }

  let data: any
  try {
    data = JSON.parse(textOf(result))
  } catch {
    data = null
  }
  if (data && typeof data.summary === 'string') return { text: `Done. ${data.summary}` }
  if (data?.totals) {
    const top = data.categories?.[0]
    return {
      text: `You've spent **${money(data.totals.spent.now)}** so far this month.\n\n- Biggest category: ${top ? `${top.category}, ${money(top.spent)}` : 'none yet'}\n- Purchases: ${data.totals.purchases.now}\n\n_(A scripted answer: ORORA_AI_FAKE is on.)_`,
    }
  }
  if (data?.payments) return { text: `You have ${data.payments.length} recurring payments, about **${money(data.monthlyTotal)}** a month.` }
  return { text: 'No problem, I left everything as it was.' }
}

export function scriptedModel(): AnyTextAdapter {
  const fake = fakeText({ model: 'scripted-claude', tokensPerSecond: 400 })
  const step = ({ request }: { request: { messages: ModelMessage[] } }) => {
    fake.appendResponses([step])
    return answer(request.messages as Message[])
  }
  fake.setResponses([step])
  return fake as AnyTextAdapter
}
