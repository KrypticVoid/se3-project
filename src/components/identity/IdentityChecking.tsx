import { useEffect, useState } from 'react'
import { Icon } from '~/components/ui/Icon'
import { Illustration } from '~/components/ui/Illustration'
import type { IdentityStatus } from '~/lib/identity/schema'
import * as messages from '~/paraglide/messages.js'

const TICK_MS = 450

/** The bank's checks, ticked off in turn, then the result and the way on. */
export function IdentityChecking({
  documentType,
  result,
  onContinue,
  continueLabel,
}: {
  documentType: 'sa_id' | 'passport'
  /** Null while the bank is still checking. */
  result: IdentityStatus | null
  onContinue: () => void
  continueLabel: string
}) {
  const checks = [
    documentType === 'sa_id' ? messages.identity_check_home_affairs() : messages.identity_check_passport(),
    messages.identity_check_sanctions(),
    messages.identity_check_address(),
  ]
  const [ticked, setTicked] = useState(0)
  useEffect(() => {
    if (ticked >= checks.length) return
    // The last tick waits for the bank's answer.
    if (ticked === checks.length - 1 && !result) return
    const timer = setTimeout(() => setTicked((count) => count + 1), result ? TICK_MS / 3 : TICK_MS)
    return () => clearTimeout(timer)
  }, [ticked, result, checks.length])
  const done = result !== null && ticked >= checks.length

  return (
    <div>
      <div className="flex items-center gap-4">
        <Illustration name="padlock" className="w-16 shrink-0" />
        <div aria-live="polite">
          <p className="font-display text-xl text-ink">{done ? messages.identity_verified_title() : messages.identity_checking_title()}</p>
          {done && result.reference && (
            <p className="mt-0.5 text-sm text-foreground-secondary">{messages.identity_verified_body({ reference: result.reference })}</p>
          )}
        </div>
      </div>
      <ul className="mt-5 flex flex-col gap-2.5">
        {checks.map((check, i) => (
          <li key={check} className="flex items-center gap-3 text-sm text-ink">
            <span
              className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full transition-colors ${i < ticked ? 'bg-success-bg text-success-text' : 'bg-surface text-foreground-muted'}`}
            >
              {i < ticked ? <Icon name="check" className="size-3.5" /> : <span className="size-1.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" />}
            </span>
            <span className={i < ticked ? '' : 'text-foreground-secondary'}>{check}</span>
          </li>
        ))}
      </ul>
      {done && result.extraReview && <p className="mt-4 text-sm text-foreground-secondary">{messages.identity_verified_review()}</p>}
      {done && (
        <button type="button" onClick={onContinue} className="btn btn-primary mt-6 w-full px-5 py-3">
          {continueLabel}
          <Icon name="arrow-right" className="size-4" />
        </button>
      )}
    </div>
  )
}
