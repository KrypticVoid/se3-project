import { Link } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { useAiMode } from '~/components/ai/useAiMode'
import { Icon } from '~/components/ui/Icon'
import type { User } from '~/lib/auth'
import { AiSection } from './AiSection'
import { AppearanceSection } from './AppearanceSection'
import { DataSection } from './DataSection'
import { CloseAccountSection, DetailsSection } from './DetailsSection'
import { SecuritySection } from './SecuritySection'
import type { ProfileViewName } from './views'

/**
 * One Profile section on its own, on a phone, with the way back to the list.
 * Focus moves to its heading, so a screen reader starts where the eyes do.
 */
export function ProfileView({ view, user }: { view: ProfileViewName; user: User }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  }, [view])

  return (
    <div ref={root} className="border-t border-border-light pb-6">
      <div className="px-3 pt-2 sm:px-5">
        <Link
          to="/dashboard/profile"
          search={(prev) => ({ ...prev, view: undefined })}
          className="btn btn-ghost min-h-11 gap-1 px-2 text-sm"
        >
          <Icon name="chevron-left" className="size-4" />
          Profile
        </Link>
      </div>
      <div key={view} className="animate-settle">
        <ViewBody view={view} user={user} />
      </div>
    </div>
  )
}

function ViewBody({ view, user }: { view: ProfileViewName; user: User }) {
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

/** The AI section, or a plain word if this account doesn't have ORORA's AI (an old link). */
function AiView() {
  const { ready, available } = useAiMode()
  if (ready && !available) {
    return <p className="px-5 pt-4 text-[0.9375rem] text-foreground-secondary sm:px-7">ORORA’s AI isn’t on for your account.</p>
  }
  return <AiSection className="pt-2" />
}
