import { useId } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Switch } from '~/components/ui/Switch'
import { useAiMode } from '~/hooks/useAiMode'
import * as messages from '~/paraglide/messages.js'

/** AI mode in the account menu; the whole row toggles it, and the menu stays open so the change shows. */
export function AiModeMenuRow() {
  const ai = useAiMode()
  const titleId = useId()
  if (!ai.ready || !ai.available) return null
  return (
    <label className="menu-item cursor-pointer justify-between">
      <span className="flex items-center gap-[0.65rem]">
        <Icon name="sparkle" className="size-4.5 text-foreground-muted" />
        <span id={titleId}>{messages.ai_mode_menu_label()}</span>
      </span>
      <Switch size="sm" checked={ai.on} onChange={(on) => ai.setOn(on, 'menu')} labelledBy={titleId} />
    </label>
  )
}
