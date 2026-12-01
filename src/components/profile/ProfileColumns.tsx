import type { ReactNode } from 'react'
import type { User } from '~/lib/auth'
import { AiSection } from './AiSection'
import { AppearanceSection } from './AppearanceSection'
import { DataSection } from './DataSection'
import { CloseAccountSection, DetailsSection } from './DetailsSection'
import { SecuritySection } from './SecuritySection'

/** A column that scrolls inside itself, so the page never does. Its sections are split by hairlines unless it places its own. */
function Column({ label, divided = true, children }: { label: string; divided?: boolean; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="scroll-area min-h-0">
      <div className={`flex min-h-full flex-col ${divided ? 'divide-y divide-border-light' : ''}`}>{children}</div>
    </div>
  )
}

/**
 * Profile on large screens: three columns side by side, split by hairlines,
 * each scrolling inside itself. You and AI mode first (the switch above the
 * fold), then how ORORA looks and how you sign in, then your data, with
 * closing the account last.
 */
export function ProfileColumns({ user }: { user: User }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-3 divide-x divide-border-light border-t border-border-light">
      <Column label="You">
        <DetailsSection user={user} />
        <AiSection />
      </Column>
      <Column label="Preferences and sign-in">
        <AppearanceSection />
        <SecuritySection user={user} />
      </Column>
      {/* Closing the account sits at the foot of the column, under its own hairline. */}
      <Column label="Your data" divided={false}>
        <DataSection />
        <CloseAccountSection user={user} className="mt-auto border-t border-border-light" />
      </Column>
    </div>
  )
}
