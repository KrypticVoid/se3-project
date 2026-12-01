import { useCallback, useSyncExternalStore } from 'react'
import { AI_DEFAULTS, type AiChoices } from '~/lib/ai/mode'
import { getAiChoices, subscribeToAiChoices } from '~/lib/ai/mode-store'

export function useAiChoices(userId: string): AiChoices {
  const snapshot = useCallback(() => getAiChoices(userId), [userId])
  return useSyncExternalStore(subscribeToAiChoices, snapshot, () => AI_DEFAULTS)
}
