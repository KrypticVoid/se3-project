import { useCallback, useMemo } from 'react'
import { useToast } from '~/components/ui/Toast'
import { useFlag, useFlagsReady } from '~/hooks/useFlags'
import { useSpending } from '~/hooks/useSpending'
import { effectiveAi, type AiChoices, type AiModeSource, type EffectiveAi } from '~/lib/ai/mode'
import { getAiChoices, setAiChoices, useAiChoices } from '~/lib/ai/mode-store'
import { pushAiChoices } from '~/lib/ai/mode-sync'
import { track } from '~/lib/analytics'

const onOff = (yes: boolean) => (yes ? 'on' : 'off')

export type AiMode = EffectiveAi & {
  /** The flags have arrived: until then `available` is false only because nothing is known yet. */
  ready: boolean
  /** The customer's stored choices, whatever the flag says (Profile shows the read and sorting as they'll be when AI is on). */
  choices: AiChoices
  setOn: (next: boolean, from: AiModeSource) => void
  setRead: (next: boolean, from: 'overview' | 'profile') => void
  setSort: (next: boolean, from: 'profile' | 'statement') => void
}

/**
 * ORORA's AI for the signed-in account: the ask-orora flag (may it have AI?)
 * and the customer's own switch and choices (do they want it?), with the ways
 * to change them. Every change applies here at once, is counted (with
 * consent), and is saved to the account's sealed backup so it follows them.
 */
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
