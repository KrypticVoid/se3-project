import { Link } from '@tanstack/react-router'
import { fetchServerSentEvents, useChat } from '@tanstack/ai-react'
import { TextPart } from '@tanstack/ai-react/ui'
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from '~/components/ui/Icon'
import { useSpending } from '~/hooks/useSpending'
import { lastRead } from '~/lib/ai/client'
import type { AiRead } from '~/lib/ai/read'
import { track } from '~/lib/analytics'
import { formatDay, formatDayYear, startOfMonth } from '~/lib/dates'
import { formatCount, formatMoneyWhole, formatSignedMoney, roundCents } from '~/lib/money'
import { CATEGORY_LABELS, type Category } from '~/lib/spending/categories'
import type { Dashboard } from '~/lib/spending/insights'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import { useChatTools } from './chat-tools'

type Props = {
  /** Where to show the conversation (the Ask page), or null while the customer is on another page. */
  slot: HTMLElement | null
  /** A question to ask as soon as the chat is free (from "Ask" links elsewhere in the app). */
  question: { text: string; nonce: number } | null
  onQuestionTaken: () => void
}

/** The chat client, with Ask ORORA's tools run in this browser (./chat-tools.ts). */
function useAskChat(threadId: string) {
  const tools = useChatTools()
  return useChat({ connection: fetchServerSentEvents('/api/chat'), threadId, tools })
}

type Chat = ReturnType<typeof useAskChat>

/** The longest question the composer takes; the count shows for the last QUESTION_NOTE_AT characters. */
const QUESTION_MAX = 1000
const QUESTION_NOTE_AT = 100

/**
 * Ask ORORA's conversation. It stays mounted from the first question until
 * the app closes, so an answer keeps arriving while the customer is on
 * another page; it shows only while the Ask page lends it a place (`slot`).
 */
export default function Conversation({ slot, question, onQuestionTaken }: Props) {
  const [threadId] = useState(() => `ask-${crypto.randomUUID()}`)
  const chat = useAskChat(threadId)
  const [draft, setDraft] = useState('')
  const [available, setAvailable] = useState<boolean | null>(null)
  /** Follow the answer as it arrives, unless the reader has scrolled up to read. */
  const stickToEnd = useRef(true)
  const busy = chat.isLoading || chat.resuming

  useEffect(() => {
    let cancelled = false
    fetch('/api/chat', { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => r.json() as Promise<{ available?: boolean }>)
      .then((status) => !cancelled && setAvailable(status.available === true))
      .catch(() => !cancelled && setAvailable(true))
    return () => {
      cancelled = true
    }
  }, [])

  // A question from elsewhere in the app: ask it once the chat is free. Just
  // after the render settles, not during it: the chat client cancels a stream
  // when its view detaches, which React's development rehearsal of a fresh
  // mount does straight away.
  const { sendMessage } = chat
  useEffect(() => {
    if (!question || busy || available === false) return
    const timer = setTimeout(() => {
      onQuestionTaken()
      stickToEnd.current = true
      track('ask_orora_asked')
      void sendMessage(question.text)
    }, 0)
    return () => clearTimeout(timer)
  }, [question, busy, available, sendMessage, onQuestionTaken])

  function send(text: string) {
    const clean = text.trim()
    if (!clean || busy) return
    stickToEnd.current = true
    setDraft('')
    track('ask_orora_asked')
    void chat.sendMessage(clean)
  }

  if (!slot) return null
  return createPortal(
    <ConversationView chat={chat} busy={busy} available={available} draft={draft} setDraft={setDraft} send={send} stickToEnd={stickToEnd} />,
    slot,
  )
}

/* -------------------------------------------------------------- the page */

function ConversationView({
  chat,
  busy,
  available,
  draft,
  setDraft,
  send,
  stickToEnd,
}: {
  chat: Chat
  busy: boolean
  available: boolean | null
  draft: string
  setDraft: (text: string) => void
  send: (text: string) => void
  stickToEnd: RefObject<boolean>
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const inputId = useId()

  // Keep track of whether the reader is at the end. The list scrolls itself at every size (on phones
  // the page keeps the screen, with the composer at its foot).
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const onScroll = () => {
      stickToEnd.current = list.scrollHeight - list.scrollTop - list.clientHeight < 64
    }
    list.addEventListener('scroll', onScroll, { passive: true })
    return () => list.removeEventListener('scroll', onScroll)
  }, [stickToEnd])

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list || !stickToEnd.current) return
    list.scrollTop = list.scrollHeight
  }, [chat.messages, chat.interrupts, busy, stickToEnd])

  // Ready to type on arrival, where there's a keyboard (on phones it would throw the keyboard up).
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true })
  }, [])

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    send(draft)
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      send(draft)
    }
  }

  const empty = chat.messages.length === 0
  const last = chat.messages.at(-1)
  const waiting = busy && (last?.role !== 'assistant' || !last.parts.some((p) => p.type === 'text' && p.content.trim()))
  const column = 'mx-auto w-full max-w-[44rem]'
  // Near the limit, a quiet count takes the disclaimer's place (same line, nothing moves) and is read with the field.
  const charactersLeft = QUESTION_MAX - draft.length
  const nearLimit = charactersLeft <= QUESTION_NOTE_AT
  const lengthId = `${inputId}-length`

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={listRef}
        className="scroll-area flex min-h-0 flex-1 flex-col px-5 pb-6 sm:px-7 lg:px-10"
        aria-live="polite"
        aria-busy={busy}
      >
        <div className={`${column} flex flex-1 flex-col`}>
          {empty ? (
            <Welcome available={available} onPick={send} />
          ) : (
            <ol className="flex flex-col gap-6 pt-2">
              {chat.messages.map((message) => (
                <li key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'flex flex-col gap-2.5'}>
                  {message.role === 'user' ? (
                    <p className="max-w-[85%] rounded-[1.25rem] rounded-br-md bg-accent-bg px-4 py-2.5 text-[0.9375rem] whitespace-pre-wrap text-ink">
                      {message.parts.map((p) => (p.type === 'text' ? p.content : '')).join('')}
                    </p>
                  ) : (
                    message.parts.map((part, index) => {
                      if (part.type === 'text') {
                        return part.content.trim() ? <TextPart key={index} content={part.content} className="chat-prose" /> : null
                      }
                      if (part.type === 'tool-call') return <ToolActivity key={part.id} part={part as ToolPart} />
                      return null
                    })
                  )}
                </li>
              ))}
              {chat.interrupts.map((interrupt) =>
                interrupt.kind === 'tool-approval' ? (
                  <li key={interrupt.id}>
                    <Approval
                      toolName={interrupt.toolName}
                      args={interrupt.originalArgs}
                      disabled={!interrupt.canResolve || chat.resuming}
                      onAnswer={(yes) => {
                        stickToEnd.current = true
                        interrupt.resolveInterrupt(yes)
                      }}
                    />
                  </li>
                ) : null,
              )}
              {waiting && (
                <li className="flex items-center gap-1.5 text-sm text-foreground-muted" aria-label="Ask ORORA is thinking">
                  <span className="size-1.5 animate-pulse rounded-full bg-current" />
                  <span className="size-1.5 animate-pulse rounded-full bg-current [animation-delay:150ms]" />
                  <span className="size-1.5 animate-pulse rounded-full bg-current [animation-delay:300ms]" />
                </li>
              )}
              {chat.error && !busy && (
                <li role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control bg-warning-soft px-3.5 py-2.5 text-sm text-warning-text">
                  <span className="mr-auto">{problemText(chat.error)}</span>
                  <button type="button" onClick={() => void chat.reload()} className="font-semibold underline underline-offset-2">
                    Try again
                  </button>
                </li>
              )}
            </ol>
          )}
        </div>
      </div>

      {/* At the foot of the column, under the list. Phones' bottom bar below it owns the home indicator's inset. */}
      <form onSubmit={onSubmit} className="shrink-0 px-5 pt-2 pb-4 sm:px-7 lg:px-10 lg:pb-5">
        <div className={column}>
          <label htmlFor={inputId} className="sr-only">
            Your question
          </label>
          <div className="glass flex items-end gap-2 rounded-[1.5rem] p-1.5 pl-4 shadow-[var(--shadow-card)] transition-colors focus-within:border-accent/50">
            <textarea
              ref={inputRef}
              id={inputId}
              rows={1}
              value={draft}
              maxLength={QUESTION_MAX}
              aria-describedby={nearLimit ? lengthId : undefined}
              disabled={available === false}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={empty ? 'Ask about your spending, budgets or goals…' : 'Ask a follow-up…'}
              className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-[0.9375rem] text-ink outline-none [field-sizing:content] placeholder:text-foreground-muted disabled:cursor-not-allowed"
            />
            {busy ? (
              <button type="button" onClick={() => chat.stop()} className="btn btn-secondary size-10 shrink-0 rounded-full p-0" aria-label="Stop">
                <Icon name="stop" className="size-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim() || available === false}
                className="btn btn-primary size-10 shrink-0 rounded-full p-0"
                aria-label="Send"
              >
                <Icon name="arrow-up" className="size-5" />
              </button>
            )}
          </div>
          {/* Phones: the disclaimer stays one unbroken line; "New chat" moves under it when they can't share a row. */}
          <div className="mt-2 flex items-start gap-x-3 gap-y-1 px-1 max-lg:flex-wrap">
            {nearLimit ? (
              <p id={lengthId} className="mr-auto min-w-0 text-xs leading-snug text-foreground-secondary">
                {charactersLeft > 0
                  ? `${formatCount(charactersLeft)} ${charactersLeft === 1 ? 'character' : 'characters'} left in this question.`
                  : `That’s the most one question can hold (${formatCount(QUESTION_MAX)} characters).`}
              </p>
            ) : (
              <Disclaimer />
            )}
            {!empty && (
              <button
                type="button"
                onClick={() => {
                  chat.stop()
                  chat.clear()
                  inputRef.current?.focus()
                }}
                className="inline-action ml-auto shrink-0 text-xs font-medium text-accent-text hover:underline"
              >
                New chat
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  )
}

/**
 * Who answers and what leaves the device. Large screens say it all in one
 * line; phones keep it to who answers, with the rest behind "What's shared".
 */
function Disclaimer() {
  const [open, setOpen] = useState(false)
  const moreId = useId()
  const shared = 'The figures it looks up leave this device to answer you; ORORA keeps no copy.'
  return (
    <div className="mr-auto min-w-0 text-xs leading-snug text-foreground-muted">
      <p className="hidden lg:block">Answered by Claude, from Anthropic. {shared}</p>
      <p className="lg:hidden">
        Answered by Claude, from Anthropic.{' '}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={moreId}
          onClick={() => setOpen((v) => !v)}
          className="inline-action font-medium text-accent-text hover:underline"
        >
          What’s shared
        </button>
      </p>
      <p id={moreId} hidden={!open} className="mt-1 lg:hidden">
        {shared}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------ first view */

/** Questions worth asking about this data: ORORA's read's own, then ones that fit what's there. */
function suggestionsFor(d: Dashboard, read: AiRead | null): string[] {
  const out: string[] = []
  const add = (question: string) => {
    if (out.length < 4 && !out.some((q) => q.toLowerCase() === question.toLowerCase())) out.push(question)
  }
  read?.questions.forEach(add)
  const label = (PERIOD_OPTIONS.find((p) => p.id === d.period)?.label ?? 'This month').toLowerCase()
  const when = d.period === 'this-month' || d.period === 'last-month' ? label : `over the ${label}`
  add(d.period === 'this-month' ? 'How is my spending going this month?' : `How did my spending go ${when}?`)
  const mover = d.insights.find((i) => i.category && i.tone === 'warning')?.category ?? d.categories[0]?.category
  if (mover) add(`What did I spend on ${CATEGORY_LABELS[mover].toLowerCase()} ${when}?`)
  if (d.budgets.rows.some((r) => r.phase === 'active')) add('Will I stay within my budgets this month?')
  else add('Suggest a budget based on what I spend')
  if (d.recurring.payments.length > 0) add('Which subscriptions am I paying for?')
  add('What were my biggest purchases this month?')
  return out
}

/** With nothing in yet, the one question worth asking doesn't need any data. */
const EMPTY_SUGGESTIONS = ['How should I set up a budget?']

function Welcome({ available, onPick }: { available: boolean | null; onPick: (question: string) => void }) {
  const { dashboard, user, period } = useSpending()
  const empty = dashboard?.empty === true
  const suggestions = !dashboard ? [] : empty ? EMPTY_SUGGESTIONS : suggestionsFor(dashboard, lastRead(user.id, period))
  return (
    // Phones keep the first view to the question, one line and three suggestions, so it fits above the composer.
    <div className="my-auto flex flex-col py-6 animate-settle max-lg:py-4 lg:py-2">
      <span className="flex size-11 items-center justify-center rounded-full bg-accent-bg text-accent-text max-lg:hidden">
        <Icon name="sparkle" className="size-5" />
      </span>
      <h2 className="mt-4 font-display text-[1.625rem] leading-tight font-normal text-ink max-lg:mt-0 max-lg:text-[1.5rem]">
        What would you like to know?
      </h2>
      {available === false ? (
        <p className="mt-2 max-w-md text-[0.9375rem] text-foreground-secondary">
          Ask ORORA isn’t switched on for this server yet. It needs an Anthropic API key on the server.
        </p>
      ) : (
        <>
          <p className="mt-2 max-w-lg text-[0.9375rem] leading-relaxed text-foreground-secondary max-lg:hidden">
            {empty
              ? 'Once a few transactions are in, ask me anything about them.'
              : 'Ask about your spending, budgets and goals in your own words. Answers come from your own transactions, opened on this device.'}
          </p>
          <p className="mt-1.5 text-[0.9375rem] text-foreground-secondary lg:hidden">
            {empty ? 'Add a few transactions, then ask me anything.' : 'Ask about your money in your own words.'}
          </p>
          {suggestions.length > 0 && (
            <>
              <h3 className="pane-title mt-7 max-lg:mt-5">Suggested for you</h3>
              <ul className="mt-1.5 flex flex-col">
                {suggestions.map((s, i) => (
                  // Phones offer three.
                  <li key={s} className={i >= 3 ? 'max-lg:hidden' : undefined}>
                    <button
                      type="button"
                      onClick={() => onPick(s)}
                      className="group -mx-3 flex min-h-11 w-[calc(100%+1.5rem)] items-center justify-between gap-3 rounded-control px-3 py-2 text-left text-[0.9375rem] text-foreground transition-colors hover:bg-glass hover:text-ink"
                    >
                      {s}
                      <Icon name="arrow-right" className="size-4 shrink-0 text-foreground-muted transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {!empty && (
            <p className="mt-6 max-w-lg text-sm text-foreground-muted max-lg:hidden">
              It can also find purchases, check your subscriptions, and set a budget or a savings goal once you approve it.
            </p>
          )}
        </>
      )}
    </div>
  )
}

/* ------------------------------------------------------ tools, on screen */

/** What went wrong, in words, from the HTTP status the chat client reports. */
function problemText(error: Error) {
  const status = (error as { status?: unknown }).status
  if (status === 401) return 'Your session has ended. Sign in again to keep asking.'
  if (status === 403) return 'Ask ORORA isn’t switched on for your account.'
  if (status === 413) return 'This conversation has grown long. Start a new chat to keep going.'
  if (status === 429) return 'Ask ORORA has answered a lot today. Try again later.'
  if (status === 503) return 'Ask ORORA isn’t switched on for this server.'
  return 'Ask ORORA couldn’t answer just now. Try again in a moment.'
}

type ToolPart = { id: string; name: string; input?: unknown; output?: unknown; state: string; approval?: { approved?: boolean } }

const periodName = (input: unknown) => {
  const id = (input as { period?: string } | undefined)?.period
  return PERIOD_OPTIONS.find((p) => p.id === id)?.label.toLowerCase() ?? 'your spending'
}

/** A quiet line for each look at the data, so it's clear where an answer came from. */
function toolLine(part: ToolPart): { icon: IconName; text: string; busy: boolean } | null {
  const done = part.output !== undefined || part.state === 'complete'
  const failed = part.state === 'error'
  const saved = (part.output as { saved?: boolean } | undefined)?.saved
  switch (part.name) {
    case 'get_spending_summary': {
      const what = periodName(part.input)
      return { icon: 'chart', text: failed ? `Couldn’t read ${what}` : done ? `Looked at ${what}` : `Looking at ${what}…`, busy: !done && !failed }
    }
    case 'get_budgets_and_goals':
      return { icon: 'wallet', text: done ? 'Checked your budgets and goals' : 'Checking your budgets and goals…', busy: !done && !failed }
    case 'get_recurring_payments':
      return { icon: 'repeat', text: done ? 'Checked your recurring payments' : 'Checking your recurring payments…', busy: !done && !failed }
    case 'find_transactions': {
      const words = (part.input as { text?: string } | undefined)?.text
      const what = words ? `your transactions for “${words}”` : 'your transactions'
      return { icon: 'search', text: done ? `Searched ${what}` : `Searching ${what}…`, busy: !done && !failed }
    }
    case 'create_budget':
    case 'create_savings_goal': {
      if (part.approval?.approved === false) return { icon: 'close', text: 'Not changed', busy: false }
      if (saved) return { icon: 'check', text: part.name === 'create_budget' ? 'Budget saved' : 'Goal saved', busy: false }
      return null
    }
    default:
      return null
  }
}

function ToolActivity({ part }: { part: ToolPart }) {
  const line = toolLine(part)
  if (!line) return null
  return (
    <>
      <p className="flex items-center gap-1.5 text-xs text-foreground-muted">
        <Icon name={line.icon} className={`size-3.5 shrink-0 ${line.busy ? 'animate-pulse' : ''}`} />
        {line.text}
      </p>
      {part.name === 'find_transactions' && part.output !== undefined && <FoundTransactions input={part.input} output={part.output} />}
    </>
  )
}

type Found = {
  count: number
  total: number
  listed: Array<{ date: string; merchant: string; category: string; amount: number }>
}

/** The purchases a search found, so the customer sees them, not just the model's summary of them. */
function FoundTransactions({ input, output }: { input: unknown; output: unknown }) {
  const { dashboard } = useSpending()
  const found = output as Found | undefined
  if (!found || !Array.isArray(found.listed) || found.count === 0) return null
  const query = (input ?? {}) as { text?: string; category?: Category; direction?: string }
  const shown = found.listed.slice(0, 5)
  const thisMonth = dashboard ? startOfMonth(dashboard.asOf) : ''
  const allThisMonth = found.listed.every((t) => t.date >= thisMonth)
  const canOpen = Boolean(query.text || query.category)
  return (
    <div className="glass animate-settle px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs text-foreground-muted">
        <span>
          <span className="num">{found.count}</span> {found.count === 1 ? 'match' : 'matches'} ·{' '}
          <span className="num">{formatMoneyWhole(Math.abs(roundCents(found.total * 100)))}</span>
        </span>
        {canOpen && (
          <Link
            to="/dashboard/transactions"
            search={{ period: allThisMonth ? 'this-month' : '12m', q: query.text, category: query.category }}
            className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
          >
            Open in Transactions <Icon name="arrow-right" className="size-3.5" />
          </Link>
        )}
      </div>
      <ul className="mt-1.5 divide-y divide-border-light">
        {shown.map((t, i) => (
          <li key={`${t.date}-${t.merchant}-${i}`} className="flex items-center gap-3 py-1.5 text-sm">
            <span className="num w-14 shrink-0 text-xs text-foreground-muted">{formatDay(t.date)}</span>
            <span className="min-w-0 flex-1 truncate text-foreground">{t.merchant}</span>
            <span className={`num shrink-0 ${t.amount > 0 ? 'text-success-text' : 'text-ink'}`}>{formatSignedMoney(roundCents(t.amount * 100))}</span>
          </li>
        ))}
      </ul>
      {found.count > shown.length && (
        <p className="pt-1 text-xs text-foreground-muted">
          and <span className="num">{found.count - shown.length}</span> more
        </p>
      )}
    </div>
  )
}

/** A change the model proposed, shown in full, waiting for a yes or a no. */
function Approval({
  toolName,
  args,
  disabled,
  onAnswer,
}: {
  toolName: string
  args: unknown
  disabled: boolean
  onAnswer: (yes: boolean) => void
}) {
  const { dashboard } = useSpending()
  let title: string
  let detail: string
  let note: string | null = null
  let confirm: string
  if (toolName === 'create_budget') {
    const { category, monthlyLimit } = args as { category: keyof typeof CATEGORY_LABELS; monthlyLimit: number }
    const existing = dashboard?.budgets.rows.find((r) => r.category === category && r.budget.period.kind === 'monthly')
    title = existing ? 'Change this budget?' : 'Set this budget?'
    detail = `${CATEGORY_LABELS[category]} · ${formatMoneyWhole(roundCents(monthlyLimit * 100))} a month`
    if (existing) note = `Now ${formatMoneyWhole(existing.limit)} a month.`
    confirm = existing ? 'Change budget' : 'Set budget'
  } else {
    const { name, target, alreadySaved, dueDate } = args as { name: string; target: number; alreadySaved?: number; dueDate?: string }
    title = 'Start this savings goal?'
    detail = `${name} · ${formatMoneyWhole(roundCents(target * 100))}${dueDate ? ` by ${formatDayYear(dueDate)}` : ''}`
    if (alreadySaved) note = `${formatMoneyWhole(roundCents(alreadySaved * 100))} already saved.`
    confirm = 'Start goal'
  }
  return (
    <div className="glass animate-settle p-4">
      <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
        <Icon name="sparkle" className="size-4 text-accent-text" />
        {title}
      </p>
      <p className="mt-1.5 text-[0.9375rem] text-ink">{detail}</p>
      {note && <p className="mt-0.5 text-sm text-foreground-secondary">{note}</p>}
      <p className="mt-1 text-xs text-foreground-muted">You can change or remove it any time in Budgets & goals.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={disabled} onClick={() => onAnswer(true)} className="btn btn-primary min-h-10 px-4 text-sm">
          {confirm}
        </button>
        <button type="button" disabled={disabled} onClick={() => onAnswer(false)} className="btn btn-ghost min-h-10 px-4 text-sm">
          Not now
        </button>
      </div>
    </div>
  )
}
