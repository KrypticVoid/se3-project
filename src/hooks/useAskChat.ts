import { fetchServerSentEvents, useChat } from '@tanstack/ai-react'
import { useMemo } from 'react'
import { useChatTools } from './useChatTools'
import { useScreen } from './useScreen'

/** The chat client, with Ask ORORA's tools run in this browser and the page it's open over sent along. */
export function useAskChat(threadId: string) {
  const tools = useChatTools()
  const screen = useScreen()
  const forwardedProps = useMemo(() => (screen ? { screen } : {}), [screen])
  return useChat({ connection: fetchServerSentEvents('/api/chat'), threadId, tools, forwardedProps })
}

export type AskChat = ReturnType<typeof useAskChat>
