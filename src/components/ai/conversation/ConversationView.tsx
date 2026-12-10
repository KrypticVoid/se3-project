import { TextPart } from '@tanstack/ai-react/ui'
import { useEffect, useId, useLayoutEffect, useRef, type ComponentProps, type FormEvent, type KeyboardEvent, type RefObject } from 'react'
import { Icon } from '~/components/ui/Icon'
import type { AskChat } from '~/hooks/useAskChat'
import { formatCount } from '~/lib/money'
import * as messages from '~/paraglide/messages.js'
import { Approval } from './Approval'
import { Disclaimer } from './Disclaimer'
import { problemText } from './problem-text'
import type { ToolPart } from './tool-line'
import { ToolActivity } from './ToolActivity'
import { Welcome } from './Welcome'

// Links and pictures in an answer could only come from text the model read, so they might be someone else's.
const PROSE_ONLY: ComponentProps<typeof TextPart>['components'] = {
  a: ({ children }) => <span>{children}</span>,
  img: () => null,
}

const QUESTION_MAX = 1000
// The count shows once this few characters are left.
const QUESTION_NOTE_AT = 100

export function ConversationView({
  chat,
  busy,
  available,
  draft,
  onDraftChange,
  onSend,
  stickToEnd,
  compact,
}: {
  chat: AskChat
  busy: boolean
  available: boolean | null
  draft: string
  onDraftChange: (text: string) => void
  onSend: (text: string) => void
  stickToEnd: RefObject<boolean>
  /** In the small panel over a page, rather than on the Ask page. */
  compact: boolean
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const inputId = useId()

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

  // Only where there's a keyboard: on phones it would throw the keyboard up.
  const focusInput = () => {
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true })
  }
  useEffect(focusInput, [])

  // The picked suggestion goes with the welcome, so focus stays for a follow-up.
  function pick(question: string) {
    onSend(question)
    focusInput()
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    onSend(draft)
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      onSend(draft)
    }
  }

  const empty = chat.messages.length === 0
  const last = chat.messages.at(-1)
  const waiting = busy && (last?.role !== 'assistant' || !last.parts.some((part) => part.type === 'text' && part.content.trim()))
  const column = 'mx-auto w-full max-w-[44rem]'
  // Near the limit, a count takes the disclaimer's line and is read with the field.
  const charactersLeft = QUESTION_MAX - draft.length
  const nearLimit = charactersLeft <= QUESTION_NOTE_AT
  const lengthId = `${inputId}-length`

  return (
    <div data-chat-compact={compact ? '' : undefined} className="flex min-h-0 flex-1 flex-col">
      <div
        ref={listRef}
        className={`scroll-area flex min-h-0 flex-1 flex-col ${compact ? 'px-4 pb-4' : 'px-5 pb-6 sm:px-7 lg:px-10'}`}
        aria-live="polite"
        aria-busy={busy}
      >
        <div className={`${column} flex flex-1 flex-col`}>
          {empty ? (
            <Welcome available={available} onPick={pick} />
          ) : (
            <ol className="flex flex-col gap-6 pt-2">
              {chat.messages.map((message) => (
                <li key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'flex flex-col gap-2.5'}>
                  {message.role === 'user' ? (
                    <p className="max-w-[85%] rounded-[1.25rem] rounded-br-md bg-accent-bg px-4 py-2.5 text-md whitespace-pre-wrap text-ink">
                      {message.parts.map((part) => (part.type === 'text' ? part.content : '')).join('')}
                    </p>
                  ) : (
                    message.parts.map((part, index) => {
                      if (part.type === 'text') {
                        return part.content.trim() ? <TextPart key={index} content={part.content} className="chat-prose" components={PROSE_ONLY} /> : null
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
                      toolCallId={interrupt.toolCallId}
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
                <li className="flex items-center gap-1.5 text-sm text-foreground-muted" aria-label={messages.ai_chat_thinking()}>
                  <span className="size-1.5 animate-pulse rounded-full bg-current" />
                  <span className="size-1.5 animate-pulse rounded-full bg-current [animation-delay:150ms]" />
                  <span className="size-1.5 animate-pulse rounded-full bg-current [animation-delay:300ms]" />
                </li>
              )}
              {chat.error && !busy && (
                <li role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control bg-warning-soft px-3.5 py-2.5 text-sm text-warning-text">
                  <span className="mr-auto">{problemText(chat.error)}</span>
                  <button type="button" onClick={() => void chat.reload()} className="font-semibold underline underline-offset-2">
                    {messages.common_try_again()}
                  </button>
                </li>
              )}
            </ol>
          )}
        </div>
      </div>

      {/* Phones' bottom bar below owns the home indicator's inset. */}
      <form onSubmit={onSubmit} className={`shrink-0 ${compact ? 'px-3 pt-2 pb-3' : 'px-5 pt-2 pb-4 sm:px-7 lg:px-10 lg:pb-5'}`}>
        <div className={column}>
          <label htmlFor={inputId} className="sr-only">
            {messages.ai_chat_input_label()}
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
              onChange={(event) => onDraftChange(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={empty ? (compact ? messages.ai_chat_placeholder_page() : messages.ai_chat_placeholder()) : messages.ai_chat_placeholder_follow_up()}
              className="max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-md text-ink outline-none [field-sizing:content] placeholder:text-foreground-muted disabled:cursor-not-allowed"
            />
            {busy ? (
              <button type="button" onClick={() => chat.stop()} className="btn btn-secondary size-10 shrink-0 rounded-full p-0" aria-label={messages.ai_chat_stop()}>
                <Icon name="stop" className="size-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim() || available === false}
                className="btn btn-primary size-10 shrink-0 rounded-full p-0"
                aria-label={messages.ai_chat_send()}
              >
                <Icon name="arrow-up" className="size-5" />
              </button>
            )}
          </div>
          {/* Phones keep the disclaimer on one line; "New chat" wraps under it when they can't share a row. */}
          <div className="mt-2 flex items-start gap-x-3 gap-y-1 px-1 chat-compact:flex-wrap">
            {nearLimit ? (
              <p id={lengthId} className="mr-auto min-w-0 text-xs leading-snug text-foreground-secondary">
                {charactersLeft > 0
                  ? messages.ai_chat_characters_left({ count: charactersLeft, shown: formatCount(charactersLeft) })
                  : messages.ai_chat_characters_max({ max: formatCount(QUESTION_MAX) })}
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
                {messages.ai_chat_new()}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  )
}
