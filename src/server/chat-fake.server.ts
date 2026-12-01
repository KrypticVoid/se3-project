import '@tanstack/react-start/server-only'
import type { AnyTextAdapter, ModelMessage, TextOptions } from '@tanstack/ai'
import { fakeText } from '@tanstack/ai/testing'
import { suggestCategories } from '~/lib/spending/classify'
import { formatMoneyWhole } from '~/lib/money'

/*
 * A stand-in for Claude in development (ORORA_AI_FAKE=true, never in a
 * production build): it follows the same steps as the real model, using the
 * same tools and answer shapes, so the AI features can be tried and tested
 * with no API key and no cost. The chat asks the browser for data, then
 * answers from what came back; the read and statement sorting answer from
 * what they're sent.
 */

type Message = ModelMessage & { toolCalls?: Array<{ function: { name: string } }> }

const textOf = (m: Message | undefined) =>
  typeof m?.content === 'string' ? m.content : Array.isArray(m?.content) ? m.content.map((p) => ('content' in p ? String(p.content) : '')).join('') : ''

const money = (rand: number) => formatMoneyWhole(rand * 100)

function answer(messages: Message[]) {
  const lastUser = messages.map((m) => m.role).lastIndexOf('user')
  const question = textOf(messages[lastUser]).toLowerCase()
  const results = messages.slice(lastUser + 1).filter((m) => m.role === 'tool')
  const result = results.at(-1)

  if (!result) {
    if (/\b(set|make|create|add)\b.*\bbudget\b/.test(question)) return { toolCalls: [{ name: 'create_budget', input: { category: 'dining', monthlyLimit: 2500 } }] }
    if (/subscription|recurring/.test(question)) return { toolCalls: [{ name: 'get_recurring_payments', input: {} }] }
    if (/\b(find|show|biggest|largest|purchases?|uber|woolworths|checkers)\b/.test(question)) {
      const words = question.match(/\b(uber|woolworths|checkers|takealot|engen|netflix)\b/)?.[1]
      return { toolCalls: [{ name: 'find_transactions', input: { ...(words ? { text: words } : {}), sort: 'largest', limit: 8 } }] }
    }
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
  if (data?.listed) {
    const first = data.listed[0]
    return {
      text: data.count
        ? `I found **${data.count}** purchases adding up to **${money(Math.abs(data.total))}**.${first ? ` The biggest was ${first.merchant}, ${money(Math.abs(first.amount))}.` : ''}`
        : 'I couldn’t find any purchases like that in the last year.',
    }
  }
  return { text: 'No problem, I left everything as it was.' }
}

/** ORORA's read, from the app's own notes in the summary it was sent. */
function scriptedRead(input: any) {
  const spending = input?.spending ?? {}
  const notes: any[] = Array.isArray(spending.notesShownInTheApp) ? spending.notesShownInTheApp : []
  const spent = spending.totals?.spent
  const top = spending.categories?.[0]
  const change = typeof spent?.changePercent === 'number' ? spent.changePercent : null
  const headline =
    spent && top
      ? `You've spent ${money(spent.now)} ${change === null ? 'so far' : change > 0 ? `, ${Math.round(change)}% more than before` : `, ${Math.round(-change)}% less than before`}, and ${top.category.toLowerCase()} is the biggest part at ${money(top.spent)}.`
      : 'Not much has happened yet this period, so there’s little to read into.'
  return {
    headline: headline.replace(' ,', ','),
    notes: notes.slice(0, 3).map((n) => ({
      tone: n.tone ?? 'neutral',
      title: n.title,
      body: `${n.detail} (Scripted: ORORA_AI_FAKE is on.)`,
      category: 'none',
      followUp: `Why is that? ${String(n.title).slice(0, 40)}`,
    })),
    questions: ['Where could I cut back this month?', 'Which subscriptions am I paying for?', 'Will I stay within my budgets?'],
  }
}

/** Categories from the app's own keyword rules, standing in for the model. */
function scriptedSort(input: any) {
  const items: Array<{ id: string; text: string }> = input?.items ?? []
  return {
    results: items.map((item) => {
      const [best] = suggestCategories(item.text, [])
      return { id: item.id, category: best?.category ?? 'other', confidence: best ? 'medium' : 'low' }
    }),
  }
}

function step(request: TextOptions) {
  const prompt = String(request.systemPrompts?.[0] ?? '')
  const messages = request.messages as Message[]
  if (/ORORA's read/.test(prompt) || /sort bank statement lines/.test(prompt)) {
    let input: unknown = null
    try {
      input = JSON.parse(textOf(messages.find((m) => m.role === 'user')))
    } catch {
      // Answer with nothing to go on.
    }
    return { text: JSON.stringify(/ORORA's read/.test(prompt) ? scriptedRead(input) : scriptedSort(input)) }
  }
  return answer(messages)
}

export function scriptedModel(): AnyTextAdapter {
  const fake = fakeText({ model: 'scripted-claude', tokensPerSecond: 400 })
  const next = ({ request }: { request: TextOptions }) => {
    fake.appendResponses([next])
    return step(request)
  }
  fake.setResponses([next])
  return fake as AnyTextAdapter
}
