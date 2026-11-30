import { useLocation } from '@tanstack/react-router'
import { fetchServerSentEvents, useChat } from '@tanstack/ai-react'
import { TextPart } from '@tanstack/ai-react/ui'
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import Dialog from '~/components/ui/Dialog'
import { Icon, type IconName } from '~/components/ui/Icon'
import { useSpending } from '~/hooks/useSpending'
import { formatDayYear } from '~/lib/dates'
import { formatMoneyWhole } from '~/lib/money'
import { CATEGORY_LABELS } from '~/lib/spending/categories'
import { PERIOD_OPTIONS } from '~/lib/spending/periods'
import { useChatTools } from './chat-tools'
import { track } from '~/lib/analytics'

type Props = {
  open: boolean
  onClose: () => void
  /** A question to ask as soon as the chat is free (from "Ask about this" buttons). */
  question: { text: string; nonce: number } | null
  onQuestionTaken: () => void
}

/** First questions, by page: what someone looking at that page is likely to wonder. */
function startersFor(pathname: string) {
  if (pathname.startsWith('/dashboard/transactions'))
    return ['What were my biggest purchases this month?', 'How much have I spent on eating out lately?', 'Is anything unusual in my spending?']
  if (pathname.startsWith('/dashboard/budgets'))
    return ['Will I stay within my budgets this month?', 'Suggest a budget based on what I spend', 'How can I reach my goals sooner?']
  return ['How is my spending going this month?', 'Where could I cut back?', 'Which subscriptions am I paying for?']
}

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

type ToolPart = { name: string; input?: unknown; output?: unknown; state: string; approval?: { approved?: boolean } }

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

export default function ChatPanel({ open, onClose, question, onQuestionTaken }: Props) {
  const tools = useChatTools()
  const [threadId] = useState(() => `ask-${crypto.randomUUID()}`)
  const chat = useChat({ connection: fetchServerSentEvents('/api/chat'), threadId, tools })
  const { pathname } = useLocation()
  const [draft, setDraft] = useState('')
  const [available, setAvailable] = useState<boolean | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const stickToEnd = useRef(true)
  const inputId = useId()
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

  // A question from elsewhere in the app: ask it once the chat is free.
  useEffect(() => {
    if (!question || busy || available === false) return
    onQuestionTaken()
    track('ask_orora_asked')
    void chat.sendMessage(question.text)
  }, [question, busy, available, chat, onQuestionTaken])

  // Follow the answer as it streams in, unless the reader has scrolled up to read.
  useEffect(() => {
    const list = listRef.current
    if (list && stickToEnd.current) list.scrollTop = list.scrollHeight
  }, [chat.messages, chat.interrupts, busy, open])

  function send(text: string) {
    const clean = text.trim()
    if (!clean || busy) return
    stickToEnd.current = true
    setDraft('')
    track('ask_orora_asked')
    void chat.sendMessage(clean)
  }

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

  return (
    <Dialog open={open} onClose={onClose} title="Ask ORORA" size="wide">
      <div className="flex h-[min(40rem,calc(100dvh-7rem))] min-h-0 flex-col max-sm:h-[calc(100dvh-7.5rem)]">
        <div
          ref={listRef}
          onScroll={(event) => {
            const el = event.currentTarget
            stickToEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
          }}
          className="scroll-area min-h-0 flex-1 px-5 py-4"
          aria-live="polite"
          aria-busy={busy}
        >
          {empty ? (
            <div className="flex h-full flex-col justify-center py-4">
              <span className="flex size-10 items-center justify-center rounded-full bg-accent-bg text-accent-text">
                <Icon name="sparkle" className="size-5" />
              </span>
              <p className="mt-3 font-display text-lg font-bold text-ink">Ask about your money</p>
              {available === false ? (
                <p className="mt-1 max-w-sm text-sm text-foreground-secondary">
                  Ask ORORA isn’t switched on for this server yet. It needs an Anthropic API key on the server.
                </p>
              ) : (
                <>
                  <p className="mt-1 max-w-sm text-sm text-foreground-secondary">
                    Answers come from your own transactions, budgets and goals. Try one of these, or ask your own.
                  </p>
                  <ul className="mt-5 flex flex-col items-start gap-2">
                    {startersFor(pathname).map((starter) => (
                      <li key={starter}>
                        <button
                          type="button"
                          onClick={() => send(starter)}
                          className="btn btn-secondary min-h-10 rounded-full px-4 text-left text-sm font-medium"
                        >
                          {starter}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : (
            <ol className="flex flex-col gap-5">
              {chat.messages.map((message) => (
                <li key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'flex flex-col gap-2'}>
                  {message.role === 'user' ? (
                    <p className="max-w-[85%] rounded-2xl rounded-br-md bg-accent-bg px-3.5 py-2 text-[0.9375rem] whitespace-pre-wrap text-ink">
                      {message.parts.map((p) => (p.type === 'text' ? p.content : '')).join('')}
                    </p>
                  ) : (
                    message.parts.map((part, index) => {
                      if (part.type === 'text') {
                        return part.content.trim() ? <TextPart key={index} content={part.content} className="chat-prose" /> : null
                      }
                      if (part.type === 'tool-call') {
                        const line = toolLine(part as ToolPart)
                        if (!line) return null
                        return (
                          <p key={part.id} className="flex items-center gap-1.5 text-xs text-foreground-muted">
                            <Icon name={line.icon} className={`size-3.5 shrink-0 ${line.busy ? 'animate-pulse' : ''}`} />
                            {line.text}
                          </p>
                        )
                      }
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

        <form onSubmit={onSubmit} className="shrink-0 border-t border-border-light px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <label htmlFor={inputId} className="sr-only">
            Your question
          </label>
          <div className="flex items-end gap-2">
            <textarea
              id={inputId}
              data-autofocus
              rows={1}
              value={draft}
              maxLength={1000}
              disabled={available === false}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Ask about your spending…"
              className="field-input max-h-32 min-h-11 resize-none [field-sizing:content]"
            />
            {busy ? (
              <button type="button" onClick={() => chat.stop()} className="btn btn-secondary size-11 shrink-0 rounded-full p-0" aria-label="Stop">
                <Icon name="stop" className="size-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim() || available === false}
                className="btn btn-primary size-11 shrink-0 rounded-full p-0"
                aria-label="Send"
              >
                <Icon name="arrow-up" className="size-5" />
              </button>
            )}
          </div>
          <div className="mt-2 flex items-start gap-3">
            <p className="mr-auto text-xs leading-snug text-foreground-muted">
              Answered by Claude, from Anthropic. The figures it looks up leave this device to answer you; ORORA keeps no copy.
            </p>
            {!empty && (
              <button
                type="button"
                onClick={() => {
                  chat.stop()
                  chat.clear()
                }}
                className="shrink-0 text-xs font-semibold text-accent-text hover:underline"
              >
                New chat
              </button>
            )}
          </div>
        </form>
      </div>
    </Dialog>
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
    detail = `${CATEGORY_LABELS[category]} · ${formatMoneyWhole(Math.round(monthlyLimit * 100))} a month`
    if (existing) note = `Now ${formatMoneyWhole(existing.limit)} a month.`
    confirm = existing ? 'Change budget' : 'Set budget'
  } else {
    const { name, target, alreadySaved, dueDate } = args as { name: string; target: number; alreadySaved?: number; dueDate?: string }
    title = 'Start this savings goal?'
    detail = `${name} · ${formatMoneyWhole(Math.round(target * 100))}${dueDate ? ` by ${formatDayYear(dueDate)}` : ''}`
    if (alreadySaved) note = `${formatMoneyWhole(Math.round(alreadySaved * 100))} already saved.`
    confirm = 'Start goal'
  }
  return (
    <div className="rounded-card border border-border-light bg-surface p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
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
