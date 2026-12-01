import { fetchServerSentEvents, useChat } from '@tanstack/ai-react'
import { useChatTools } from './useChatTools'

/** The chat client, with Ask ORORA's tools run in this browser. */
export function useAskChat(threadId: string) {
  const tools = useChatTools()
  return useChat({ connection: fetchServerSentEvents('/api/chat'), threadId, tools })
}

export type AskChat = ReturnType<typeof useAskChat>
