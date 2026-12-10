import { Outlet, useLocation } from '@tanstack/react-router'
import * as messages from '~/paraglide/messages.js'
import { SiteFooter } from './SiteFooter'
import { SiteHeader } from './SiteHeader'

export function RootLayout() {
  const { pathname } = useLocation()
  // The signed-in app brings its own shell (masthead and, on phones, a bottom bar).
  if (pathname.startsWith('/dashboard')) return <Outlet />
  return (
    // One viewport tall, so only inner panels scroll; the aurora reaches under the notch, content doesn't.
    <div className="aurora safe-x grid h-dvh grid-rows-[auto_1fr_auto] overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <a href="#main" className="skip-link">
        {messages.shell_skip_link()}
      </a>
      <SiteHeader />
      {/* relative: absolutely positioned descendants stay in the clipped area, so the page can't grow. */}
      <main id="main" className="relative min-h-0 min-w-0 overflow-hidden">
        <Outlet />
      </main>
      {/* Same width as the public header, so the two line up. */}
      <SiteFooter frame="max-w-7xl px-3 sm:px-5 lg:px-6" />
    </div>
  )
}
