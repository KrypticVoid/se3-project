import type { ReactNode } from 'react'
import { AskWidget } from '~/components/ai/AskWidget'
import type { User } from '~/lib/auth'
import * as messages from '~/paraglide/messages.js'
import { BottomNav } from './shell/BottomNav'
import { Masthead } from './shell/Masthead'
import { SiteFooter } from './SiteFooter'

/** The signed-in app frame: a masthead over each page; phones swap the page links for a bottom bar. */
export function AppShell({ user, children }: { user: User; children: ReactNode }) {
  return (
    // overflow-clip, not hidden: clipped areas can't be scrolled by focus or script either.
    <div className="aurora flex h-dvh flex-col overflow-clip">
      <a href="#main" className="skip-link">
        {messages.shell_skip_link()}
      </a>
      <Masthead user={user} />
      {/* safe-x keeps clear of the notch in landscape (viewport-fit=cover). */}
      <main id="main" tabIndex={-1} className="safe-x relative flex min-h-0 flex-1 flex-col overflow-clip outline-none">
        {children}
        <AskWidget />
      </main>
      {/* Large screens with height to spare; phones have the bottom bar there instead. */}
      <SiteFooter signedIn className="hidden lg:tall:block" />
      <BottomNav />
    </div>
  )
}
