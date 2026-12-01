import { Icon, type IconName } from '~/components/ui/Icon'
import { VIEW_ROW } from './profile-classes'
import type { ProfileViewName } from './profile-views'
import { ProfileViewLink } from './ProfileViewLink'

export function ProfileViewRow({ view, icon, label, value }: { view: ProfileViewName; icon: IconName; label: string; value: string }) {
  return (
    <li>
      <ProfileViewLink view={view} className={`${VIEW_ROW} gap-3`}>
        <Icon name={icon} className="size-5 shrink-0 text-foreground-muted" />
        <span className="text-md text-ink">{label}</span>
        <span className="ml-auto min-w-0 truncate text-sm text-foreground-muted">{value}</span>
        <Icon name="chevron-right" className="size-4 shrink-0 text-foreground-muted" />
      </ProfileViewLink>
    </li>
  )
}
