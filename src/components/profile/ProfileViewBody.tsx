import type { User } from '~/lib/auth'
import { AiView } from './AiView'
import { AppearanceSection } from './AppearanceSection'
import { CloseAccountSection } from './CloseAccountSection'
import { DataSection } from './DataSection'
import { DetailsSection } from './DetailsSection'
import type { ProfileViewName } from './profile-views'
import { SecuritySection } from './SecuritySection'

export function ProfileViewBody({ view, user }: { view: ProfileViewName; user: User }) {
  switch (view) {
    case 'details':
      return (
        <>
          <DetailsSection user={user} className="pt-2" />
          <CloseAccountSection user={user} className="border-t border-border-light" />
        </>
      )
    case 'ai':
      return <AiView />
    case 'appearance':
      return <AppearanceSection className="pt-2" />
    case 'security':
      return <SecuritySection user={user} className="pt-2" />
    case 'data':
      return <DataSection className="pt-2" />
  }
}
