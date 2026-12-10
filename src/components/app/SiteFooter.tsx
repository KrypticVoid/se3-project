import { Link } from '@tanstack/react-router'
import { OroraLogo } from '~/components/brand/OroraLogo'
import { Icon } from '~/components/ui/Icon'
import * as messages from '~/paraglide/messages.js'

/** The quiet line at the foot of every page, with the two promises about the customer's data. */
export function SiteFooter({
  signedIn = false,
  frame = 'max-w-[1500px] px-5 sm:px-7 lg:px-10',
  className = '',
}: {
  signedIn?: boolean
  /** Width and side padding, matching the header above. */
  frame?: string
  className?: string
}) {
  const year = new Date().getFullYear()
  return (
    <footer className={`shrink-0 ${className}`}>
      <div className={`mx-auto w-full ${frame}`}>
        <div className="flex h-12 items-center justify-between gap-6 border-t border-border-light text-xs text-foreground-muted">
          <p className="flex shrink-0 items-center gap-2">
            <OroraLogo className="h-[1.25em] w-auto shrink-0 opacity-80" />
            <span aria-hidden="true">·</span>
            <span>{messages.shell_footer_copyright({ year })}</span>
          </p>

          <p className="hidden min-w-0 items-center gap-1.5 truncate md:flex">
            <Icon name="shield" className="size-3.5 shrink-0 text-success" />
            <span className="truncate">{messages.shell_footer_promise()}</span>
          </p>

          {signedIn ? (
            <nav aria-label={messages.shell_footer_nav_label()} className="flex shrink-0 items-center">
              <Link to="/dashboard/profile" className="inline-flex min-h-8 items-center gap-1 rounded-control px-1 hover:text-ink hover:underline">
                {messages.shell_footer_profile_link()}
                <Icon name="arrow-right" className="size-3.5" />
              </Link>
            </nav>
          ) : (
            <p className="hidden shrink-0 sm:block">{messages.shell_footer_tagline()}</p>
          )}
        </div>
      </div>
    </footer>
  )
}
