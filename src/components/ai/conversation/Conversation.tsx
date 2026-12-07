import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAskChat } from '~/hooks/useAskChat'
import { track } from '~/lib/analytics'
import { apiRequest } from '~/lib/api'
import { ConversationView } from './ConversationView'

type ConversationProps = {
  /** Where to show the conversation (the Ask page or the small panel), or null while neither is open. */
  slot: HTMLElement | null
  compact: boolean
  /** A question to ask as soon as the chat is free, from "Ask" links elsewhere in the app. */
  question: { text: string; nonce: number } | null
  onQuestionTaken: () => void
}

/** Ask ORORA's conversation: mounted from the first question until the app closes, shown only in `slot`. */
export function Conversation({ slot, compact, question, onQuestionTaken }: ConversationProps) {
  const [threadId] = useState(() => `ask-${crypto.randomUUID()}`)
  const chat = useAskChat(threadId)
  const [draft, setDraft] = useState('')
  const [available, setAvailable] = useState<boolean | null>(null)
  // Follow the answer as it arrives, unless the reader has scrolled up.
  const stickToEnd = useRef(true)
  const busy = chat.isLoading || chat.resuming

  // A failed check reads as unavailable, so a question isn't typed only to fail.
  useEffect(() => {
    let cancelled = false
    apiRequest('/api/chat')
      .then((status) => !cancelled && setAvailable((status as { available?: unknown } | null)?.available === true))
      .catch(() => !cancelled && setAvailable(false))
    return () => {
      cancelled = true
    }
  }, [])

  // After the render settles: the client cancels a stream when its view detaches, as React's dev remount does.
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
    <ConversationView
      chat={chat}
      busy={busy}
      available={available}
      draft={draft}
      onDraftChange={setDraft}
      onSend={send}
      stickToEnd={stickToEnd}
      compact={compact}
    />,
    slot,
  )
}
