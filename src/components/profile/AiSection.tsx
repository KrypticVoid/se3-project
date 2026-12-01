import { useAiMode } from '~/components/ai/useAiMode'
import { Icon } from '~/components/ui/Icon'
import { Switch } from '~/components/ui/Switch'
import { useSpending } from '~/hooks/useSpending'
import { Section, SwitchRow } from './parts'

/**
 * Profile → AI mode: one switch for all of ORORA's AI, and, while it's on,
 * the two features that send something without a question being asked each
 * time, each with its own yes. Turning AI on never says yes to them for the
 * customer, and turning it off keeps their answers for when it's back on.
 * Hidden while the flags load, and when the account doesn't have ORORA's AI.
 */
export function AiSection({ className }: { className?: string }) {
  const ai = useAiMode()
  const { user } = useSpending()
  if (!ai.ready || !ai.available) return null

  return (
    <Section
      id="ai-title"
      title="AI mode"
      className={className}
      action={<Switch checked={ai.on} onChange={(on) => ai.setOn(on, 'profile')} labelledBy="ai-title" describedBy="ai-state" />}
    >
      <p className="text-sm text-foreground-muted">ORORA’s AI, with Claude from Anthropic.</p>
      <p id="ai-state" className="mt-3 text-[0.9375rem] leading-relaxed text-foreground-secondary">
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
    </Section>
  )
}

/** Exactly what's sent, for whoever wants to know, out of the way of whoever doesn't. */
function WhatLeaves() {
  return (
    <details className="group mt-1">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-foreground-secondary hover:text-ink [&::-webkit-details-marker]:hidden">
        <Icon name="chevron-right" className="size-4 transition-transform group-open:rotate-90" />
        What leaves this device
      </summary>
      <ul className="mt-1 flex flex-col gap-2 pb-1 pl-5.5 text-sm leading-relaxed text-foreground-secondary">
        <li>
          <span className="text-ink">Asking a question:</span> your question, and the figures ORORA looks up to answer it.
        </li>
        <li>
          <span className="text-ink">ORORA’s read:</span> the period’s totals, categories, top merchants, budgets and goals.
        </li>
        <li>
          <span className="text-ink">Sorting a statement:</span> the names and amounts of purchases ORORA hasn’t seen before.
        </li>
        <li>They go to Claude, from Anthropic, to write the answer. ORORA keeps no copy.</li>
      </ul>
    </details>
  )
}
