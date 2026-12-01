import { useId } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Switch } from '~/components/ui/Switch'
import { useAiMode } from './useAiMode'

/**
 * AI mode in the account menu: one tap from anywhere, as a row with its
 * switch (the whole row toggles it). The menu stays open, so the change shows.
 * Only for accounts that have ORORA's AI.
 */
export function AiModeMenuRow() {
  const ai = useAiMode()
  const titleId = useId()
  if (!ai.ready || !ai.available) return null
  return (
    <label className="menu-item cursor-pointer justify-between">
      <span className="flex items-center gap-[0.65rem]">
        <Icon name="sparkle" className="size-4.5 text-foreground-muted" />
        <span id={titleId}>AI mode</span>
      </span>
      <Switch size="sm" checked={ai.on} onChange={(on) => ai.setOn(on, 'menu')} labelledBy={titleId} />
    </label>
  )
}
