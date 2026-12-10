import '@tanstack/react-start/server-only'
/* eslint-disable @typescript-eslint/no-explicit-any -- a stand-in for the model in development, reading loosely shaped inputs */
import type { AnyTextAdapter, ModelMessage, TextOptions } from '@tanstack/ai'
import { fakeText } from '@tanstack/ai/testing'
import { suggestCategories } from '~/lib/spending/classify'
import { formatMoneyWhole } from '~/lib/money'

// A stand-in for Claude in development (ORORA_AI_FAKE=true): same tools and shapes, no key, no cost.

type Message = ModelMessage & { toolCalls?: Array<{ function: { name: string } }> }

const textOf = (message: Message | undefined) =>
  typeof message?.content === 'string' ? message.content : Array.isArray(message?.content) ? message.content.map((part) => ('content' in part ? String(part.content) : '')).join('') : ''

const money = (rand: number) => formatMoneyWhole(rand * 100)
const call = (name: string, input: Record<string, unknown>) => ({ toolCalls: [{ name, input }] })

function answer(messages: Message[]) {
  const lastUser = messages.map((message) => message.role).lastIndexOf('user')
  const question = textOf(messages[lastUser]).toLowerCase()
  const results = messages.slice(lastUser + 1).filter((message) => message.role === 'tool')
  const result = results.at(-1)

  if (!result) {
    const amount = Number(question.match(/r\s?([\d\s]+)/)?.[1]?.replace(/\s/g, '') || 0)
    const page = question.match(/\b(transactions|budgets|goals|accounts|profile)\b/)?.[1]
    if (/\bconnect\b.*\bbank\b/.test(question)) return call('open_page', { page: 'connect_bank' })
    if (/\b(take me|open|go to)\b/.test(question) && page) return call('open_page', { page })
    if (/\b(dark|light) (mode|theme)\b/.test(question)) return call('change_settings', { theme: question.includes('dark') ? 'dark' : 'light' })
    if (/\bafford\b|safe(ly)? to spend|safely spend/.test(question)) return call('get_safe_to_spend', amount ? { amount } : {})
    if (/\btrack\b.*\b(debt|card|loan)\b/.test(question))
      return call('save_goal', { kind: 'debt', name: 'Credit card', target: 8000, interestRate: 20.75, monthlyRepayment: 900 })
    if (/interest|pay (it |this )?off|sooner/.test(question)) return call('plan_debt_payoff', {})
    if (/\bsort\b.*\bother\b/.test(question)) return call('find_transactions', { category: 'other', limit: 50 })
    if (/\badd\b/.test(question) && amount) {
      const merchant = question.match(/\bat ([a-z' ]+?)(?: today| yesterday|$)/)?.[1]
      return call('add_transaction', { type: 'spent', amount, ...(merchant ? { merchant: merchant.replace(/\b\w/g, (letter) => letter.toUpperCase()) } : {}) })
    }
    if (/\b(set|make|create)\b.*\bbudget\b/.test(question)) return call('save_budget', { category: 'dining', limit: 2500 })
    if (/subscription|recurring/.test(question)) return call('get_recurring_payments', {})
    if (/\b(find|show|biggest|largest|purchases?|uber|woolworths|checkers)\b/.test(question)) {
      const words = question.match(/\b(uber|woolworths|checkers|takealot|engen|netflix)\b/)?.[1]
      return call('find_transactions', { ...(words ? { text: words } : {}), sort: 'largest', limit: 8 })
    }
    return call('get_spending_summary', { period: 'this-month' })
  }

  let data: any
  try {
    data = JSON.parse(textOf(result))
  } catch {
    data = null
  }
  if (data && typeof data.summary === 'string') return { text: `Done. ${data.summary}` }
  if (data?.opened) return { text: `I’ve opened ${data.opened} for you.` }
  if (data?.problem) return { text: data.problem }
  if (data?.safeToSpend && typeof data.safeToSpend === 'object') {
    const safe = data.safeToSpend
    const fits = data.check ? (data.check.fits ? ' Yes, that fits.' : ' That would be more than is safe right now.') : ''
    return { text: `About **${money(safe.safe)}** is safe to spend until ${safe.untilWhat}, roughly ${money(safe.perDay ?? 0)} a day.${fits}` }
  }
  if (Array.isArray(data?.debts)) {
    const top = data.debts[0]
    return { text: top ? `Your most expensive debt is ${top.name}${top.interestRatePerYear ? ` at ${top.interestRatePerYear}% a year` : ''}. Paying extra on it first saves the most.` : 'You aren’t tracking any debts yet.' }
  }
  if (Array.isArray(data?.listed) && /\bsort\b/.test(question) && data.listed.length && !results.some((message) => /saved/.test(textOf(message)))) {
    return call('recategorize_transactions', { transactionIds: data.listed.map((transaction: any) => transaction.id).slice(0, 50), category: 'shopping' })
  }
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
    notes: notes.slice(0, 3).map((note) => ({
      tone: note.tone ?? 'neutral',
      title: note.title,
      body: `${note.detail} (Scripted: ORORA_AI_FAKE is on.)`,
      category: 'none',
      followUp: `Why is that? ${String(note.title).slice(0, 40)}`,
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
      input = JSON.parse(textOf(messages.find((message) => message.role === 'user')))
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
