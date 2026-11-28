import { Link } from '@tanstack/react-router'
import { OroraMark } from '~/components/brand/OroraMark'
import { Icon } from '~/components/ui/Icon'

/**
 * The quiet line at the foot of every page: who we are, the two promises
 * about the customer's data (both true of how the app works: banks connect
 * read-only, and the vault is sealed with AES-256-GCM), and, when signed in,
 * the way to their data and settings. One hairline, small type, no colour.
 */
export function SiteFooter({
  signedIn = false,
  frame = 'max-w-[1500px] px-5 sm:px-7 lg:px-10',
  className = '',
}: {
  signedIn?: boolean
  /** Width and side padding, matching the header above (the app's masthead by default). */
  frame?: string
  className?: string
}) {
  const year = new Date().getFullYear()
  return (
    <footer className={`shrink-0 ${className}`}>
      <div className={`mx-auto w-full ${frame}`}>
        <div className="flex h-12 items-center justify-between gap-6 border-t border-border-light text-xs text-foreground-muted">
          <p className="flex shrink-0 items-center gap-2">
            <OroraMark className="h-3.5 w-auto shrink-0 opacity-80" />
            <span className="font-medium text-foreground-secondary">ORORA</span>
            <span aria-hidden="true">·</span>
            <span>© {year}</span>
          </p>

          <p className="hidden min-w-0 items-center gap-1.5 truncate md:flex">
            <Icon name="shield" className="size-3.5 shrink-0 text-success" />
            <span className="truncate">Read-only bank access · your data sealed with AES-256-GCM</span>
          </p>

          {signedIn ? (
            <nav aria-label="Footer" className="flex shrink-0 items-center">
              <Link to="/dashboard/profile" className="inline-flex min-h-8 items-center gap-1 rounded-control px-1 hover:text-ink hover:underline">
                Profile &amp; data
                <Icon name="arrow-right" className="size-3.5" />
              </Link>
            </nav>
          ) : (
            <p className="hidden shrink-0 sm:block">Spending insights, kept private</p>
          )}
        </div>
      </div>
    </footer>
  )
}
