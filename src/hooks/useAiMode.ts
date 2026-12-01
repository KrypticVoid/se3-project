import { useCallback, useMemo } from 'react'
import { effectiveAi, type AiChoices, type AiModeSource, type EffectiveAi } from '~/lib/ai/mode'
import { useAiChoices } from '~/hooks/useAiChoices'
import { getAiChoices, setAiChoices } from '~/lib/ai/mode-store'
import { pushAiChoices } from '~/lib/ai/mode-sync'
import { track } from '~/lib/analytics'
import { useFlag } from './useFlag'
import { useFlagsReady } from './useFlagsReady'
import { useSpending } from './useSpending'
import { useToast } from './useToast'

const onOff = (yes: boolean) => (yes ? 'on' : 'off')

export type AiMode = EffectiveAi & {
  /** The flags have arrived; until then `available` is false only because nothing is known yet. */
  ready: boolean
  /** The customer's stored choices, whatever the flag says. */
  choices: AiChoices
  setOn: (next: boolean, from: AiModeSource) => void
  setRead: (next: boolean, from: 'overview' | 'profile') => void
  setSort: (next: boolean, from: 'profile' | 'statement') => void
}

/** ORORA's AI for the account: the ask-orora flag, the customer's own switch and choices, and setters. */
export function useAiMode(): AiMode {
  const flag = useFlag('ask-orora')
  const ready = useFlagsReady()
  const { user } = useSpending()
  const { notify } = useToast()
  const choices = useAiChoices(user.id)

  const change = useCallback(
    (patch: Partial<Omit<AiChoices, 'changedAt'>>) => {
      setAiChoices(user.id, patch)
      void pushAiChoices(user.id)
    },
    [user.id],
  )

  const setOn = useCallback(
    (next: boolean, from: AiModeSource) => {
      if (getAiChoices(user.id).on === next) return
      track('ai_mode_changed', { choice: onOff(next), from })
      change({ on: next })
      notify({ message: next ? 'AI mode is on' : 'AI mode is off' })
    },
    [user.id, change, notify],
  )

  const setRead = useCallback(
    (next: boolean, from: 'overview' | 'profile') => {
      if (getAiChoices(user.id).read === next) return
      track('ai_read_answered', { choice: onOff(next), from })
      change({ read: next })
    },
    [user.id, change],
  )

  const setSort = useCallback(
    (next: boolean, from: 'profile' | 'statement') => {
      if (getAiChoices(user.id).sort === next) return
      track('ai_sort_answered', { choice: onOff(next), from })
      change({ sort: next })
    },
    [user.id, change],
  )

  return useMemo(
    () => ({ ...effectiveAi(flag, choices), ready, choices, setOn, setRead, setSort }),
    [flag, choices, ready, setOn, setRead, setSort],
  )
}
