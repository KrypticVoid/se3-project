import { useState } from 'react'
import { NewRecoveryCodeForm } from '~/components/auth/recovery-code/NewRecoveryCodeForm'
import { m } from '~/paraglide/messages.js'
import { KeptCodeForm } from './KeptCodeForm'
import { StepHeading } from './StepHeading'

/** Step 1 without the code, which only lived in memory: type the kept code in, or make a fresh one. */
export function RenewCodeStep({ line, replaced }: { line: string | null; replaced: boolean }) {
  // Someone who wrote the code down keeps it; only without it does the password make a new one.
  const [way, setWay] = useState<'kept' | 'fresh'>(replaced ? 'fresh' : 'kept')
  return (
    <div>
      <StepHeading line={line} title={m.welcome_recovery_title()} illustration="padlock">
        {replaced
          ? m.recovery_code_replaced_intro()
          : way === 'kept'
            ? m.welcome_recovery_renew_kept_body()
            : m.welcome_recovery_renew_fresh_body()}
      </StepHeading>
      <div className="mt-6">
        {way === 'kept' && !replaced ? (
          <KeptCodeForm onFresh={() => setWay('fresh')} />
        ) : (
          <>
            <NewRecoveryCodeForm intro="" />
            {!replaced && (
              <button type="button" onClick={() => setWay('kept')} className="mt-4 text-sm text-accent-text hover:underline">
                {m.welcome_recovery_renew_have_code()}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
