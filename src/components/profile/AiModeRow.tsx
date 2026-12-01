import { useId } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Switch } from '~/components/ui/Switch'
import { useAiMode } from '~/hooks/useAiMode'
import { ProfileViewLink } from './ProfileViewLink'

// Asking is always in use; the read and sorting only once said yes to.
function inUse(read: boolean, sort: boolean) {
  if (read && sort) return 'Ask, read and sorting'
  if (read) return 'Ask and ORORA’s read'
  if (sort) return 'Ask and sorting'
  return 'Ask about your money'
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
          AI mode
        </span>
        <span className="block truncate text-sm text-foreground-muted">{ai.on ? `On · ${inUse(ai.read === true, ai.sort)}` : 'Off · nothing is sent to Claude'}</span>
      </ProfileViewLink>
      <Switch checked={ai.on} onChange={(on) => ai.setOn(on, 'profile')} labelledBy={titleId} className="relative z-10" />
    </div>
  )
}
