import { Switch } from '~/components/ui/Switch'
import { useAiMode } from '~/hooks/useAiMode'
import { useSpending } from '~/hooks/useSpending'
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
      title="AI mode"
      className={className}
      action={<Switch checked={ai.on} onChange={(on) => ai.setOn(on, 'profile')} labelledBy="ai-title" describedBy="ai-state" />}
    >
      <p className="text-sm text-foreground-muted">ORORA’s AI, with Claude from Anthropic.</p>
      <p id="ai-state" className="mt-3 text-md leading-relaxed text-foreground-secondary">
        {ai.on
          ? 'Ask about your money in your own words, and get help on your overview and with statements. Nothing is sent until you use it.'
          : 'Off. Ask, ORORA’s read and AI sorting are hidden, and nothing about your money is sent to Claude.'}
      </p>

      {ai.on && (
        <div className="mt-4 animate-settle border-t border-border-light pt-2">
          <SwitchRow
            title="ORORA’s read on the overview"
            detail="A short summary of the period you’re looking at."
            checked={ai.read === true}
            onChange={(yes) => ai.setRead(yes, 'profile')}
          />
          <SwitchRow
            title="Sort new statement purchases"
            detail="Sorted as you upload; you still check every row."
            checked={ai.sort}
            onChange={(yes) => ai.setSort(yes, 'profile')}
          />
          <WhatLeaves />
        </div>
      )}

      <p className="mt-4 text-xs text-foreground-muted">
        {user.demo ? 'Saved on this device.' : 'Follows you to the other devices you sign in on.'}
      </p>
    </ProfileSection>
  )
}
