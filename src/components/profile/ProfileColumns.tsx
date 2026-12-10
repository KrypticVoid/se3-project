import type { User } from '~/lib/auth'
import * as messages from '~/paraglide/messages.js'
import { AiSection } from './AiSection'
import { AppearanceSection } from './AppearanceSection'
import { CloseAccountSection } from './CloseAccountSection'
import { DataSection } from './DataSection'
import { DetailsSection } from './DetailsSection'
import { ProfileColumn } from './ProfileColumn'
import { SecuritySection } from './SecuritySection'

/** Profile on large screens: three columns, each scrolling inside itself, with closing the account last. */
export function ProfileColumns({ user }: { user: User }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-3 divide-x divide-border-light border-t border-border-light">
      <ProfileColumn label={messages.profile_column_you()}>
        <DetailsSection user={user} />
        <AiSection />
      </ProfileColumn>
      <ProfileColumn label={messages.profile_column_preferences()}>
        <AppearanceSection />
        <SecuritySection user={user} />
      </ProfileColumn>
      {/* Closing the account sits at the foot of the column, under its own hairline. */}
      <ProfileColumn label={messages.profile_column_data()} divided={false}>
        <DataSection />
        <CloseAccountSection user={user} className="mt-auto border-t border-border-light" />
      </ProfileColumn>
    </div>
  )
}
