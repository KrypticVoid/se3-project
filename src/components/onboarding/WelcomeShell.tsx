import type { ReactNode } from 'react'
import { AccountMenu } from '~/components/app/AccountMenu'
import { OroraLogo } from '~/components/brand/OroraLogo'
import { ThemeToggle } from '~/components/ui/ThemeToggle'
import type { User } from '~/lib/auth'
import * as messages from '~/paraglide/messages.js'

/** The welcome's frame: the logo and Sign out around one column, with nowhere else to go yet. */
export function WelcomeShell({ user, children }: { user: User; children: ReactNode }) {
  return (
    <div className="aurora safe-x flex h-dvh flex-col overflow-clip pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <a href="#main" className="skip-link">
        {messages.shell_skip_link()}
      </a>
      <header className="shrink-0">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-5 sm:px-7 lg:h-[4.5rem] lg:px-10">
          {/* Not a link: until the welcome is done, there's nowhere else to go. */}
          <p className="flex items-center text-lg leading-none lg:text-xl">
            <OroraLogo className="h-[1.25em] w-auto shrink-0" />
          </p>
          <div className="flex items-center gap-1 sm:gap-2">
            <ThemeToggle />
            {/* No rows of its own: Sign out is the only way off the welcome. */}
            <AccountMenu user={user} />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="relative flex min-h-0 flex-1 flex-col outline-none">
        <div className="scroll-area flex min-h-0 flex-1 flex-col">
          <div className="mx-auto my-auto w-full max-w-[30rem] px-5 pt-2 pb-8 sm:max-w-[33rem] sm:px-6 sm:pb-12">{children}</div>
        </div>
      </main>
    </div>
  )
}
