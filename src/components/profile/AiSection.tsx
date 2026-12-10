import { Switch } from '~/components/ui/Switch'
import { useAiMode } from '~/hooks/useAiMode'
import { useSpending } from '~/hooks/useSpending'
import * as messages from '~/paraglide/messages.js'
import { ProfileSection } from './ProfileSection'
import { SwitchRow } from './SwitchRow'
import { WhatLeaves } from './WhatLeaves'

/** One switch for ORORA's AI, then the two features that send without asking, each with its own yes. */
export function AiSection({ className }: { className?: string }) {
  const ai = useAiMode()
  const { user } = useSpending()
  if (!ai.ready || !ai.available) return null

  return (
    <ProfileSection
      id="ai-title"
      title={messages.profile_ai_title()}
      className={className}
      action={<Switch checked={ai.on} onChange={(on) => ai.setOn(on, 'profile')} labelledBy="ai-title" describedBy="ai-state" />}
    >
      <p className="text-sm text-foreground-muted">{messages.profile_ai_subtitle()}</p>
      <p id="ai-state" className="mt-3 text-md leading-relaxed text-foreground-secondary">
        {ai.on ? messages.profile_ai_state_on() : messages.profile_ai_state_off()}
      </p>

      {ai.on && (
        <div className="mt-4 animate-settle border-t border-border-light pt-2">
          <SwitchRow
            title={messages.profile_ai_read_title()}
            detail={messages.profile_ai_read_detail()}
            checked={ai.read === true}
            onChange={(yes) => ai.setRead(yes, 'profile')}
          />
          <SwitchRow
            title={messages.profile_ai_sort_title()}
            detail={messages.profile_ai_sort_detail()}
            checked={ai.sort}
            onChange={(yes) => ai.setSort(yes, 'profile')}
          />
          <WhatLeaves />
        </div>
      )}

      <p className="mt-4 text-xs text-foreground-muted">
        {user.demo ? messages.profile_ai_saved_here() : messages.profile_ai_synced()}
      </p>
    </ProfileSection>
  )
}
