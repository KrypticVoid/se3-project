import { useState } from 'react'
import { NewRecoveryCodeForm } from '~/components/auth/recovery-code/NewRecoveryCodeForm'
import { KeptCodeForm } from './KeptCodeForm'
import { RECOVERY_STEP_TITLE } from './recovery-step-title'
import { StepHeading } from './StepHeading'

/** Step 1 without the code, which only lived in memory: type the kept code in, or make a fresh one. */
export function RenewCodeStep({ line, replaced }: { line: string | null; replaced: boolean }) {
  // Someone who wrote the code down keeps it; only without it does the password make a new one.
  const [way, setWay] = useState<'kept' | 'fresh'>(replaced ? 'fresh' : 'kept')
  return (
    <div>
      <StepHeading line={line} title={RECOVERY_STEP_TITLE} illustration="padlock">
        {replaced
          ? 'A newer recovery code was made on another device, so the one shown here no longer works. Enter your password to make a fresh one.'
          : way === 'kept'
            ? 'For your safety, your recovery code is shown only once. If you saved it, type it in so we know it’s kept.'
            : 'Enter your password to make a fresh recovery code. The old one will stop working.'}
      </StepHeading>
      <div className="mt-6">
        {way === 'kept' && !replaced ? (
          <KeptCodeForm onFresh={() => setWay('fresh')} />
        ) : (
          <>
            <NewRecoveryCodeForm intro="" />
            {!replaced && (
              <button type="button" onClick={() => setWay('kept')} className="mt-4 text-sm text-accent-text hover:underline">
                I have my code after all
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
