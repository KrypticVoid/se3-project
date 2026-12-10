import { useId } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Switch } from '~/components/ui/Switch'
import { useAiMode } from '~/hooks/useAiMode'
import * as messages from '~/paraglide/messages.js'
import { ProfileViewLink } from './ProfileViewLink'

// Asking is always in use; the read and sorting only once said yes to.
function inUse(read: boolean, sort: boolean) {
  if (read && sort) return messages.profile_ai_row_on_all()
  if (read) return messages.profile_ai_row_on_read()
  if (sort) return messages.profile_ai_row_on_sort()
  return messages.profile_ai_row_on_ask()
}

/** AI mode on a frosted panel: the switch for one tap; the words open the section. */
export function AiModeRow() {
  const ai = useAiMode()
  const titleId = useId()
  // Holds its height while the flags load, so the list doesn't jump.
  if (!ai.ready) return <div aria-hidden="true" className="min-h-[4.5rem]" />
  if (!ai.available) return null
  return (
    <div className="glass relative flex min-h-[4.5rem] items-center gap-3 py-2 pr-3 pl-4">
      <Icon name="sparkle" className="size-5 shrink-0 text-accent-text" />
      <ProfileViewLink view="ai" className="row-action min-w-0 flex-1">
        <span id={titleId} className="block text-md text-ink">
          {messages.profile_ai_title()}
        </span>
        <span className="block truncate text-sm text-foreground-muted">{ai.on ? inUse(ai.read === true, ai.sort) : messages.profile_ai_row_off()}</span>
      </ProfileViewLink>
      <Switch checked={ai.on} onChange={(on) => ai.setOn(on, 'profile')} labelledBy={titleId} className="relative z-10" />
    </div>
  )
}
