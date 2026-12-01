import { Outlet, useLocation } from '@tanstack/react-router'
import { useSpending } from '~/hooks/useSpending'
import { FirstLoad } from './FirstLoad'
import { FRAME } from './frame'
import { LoadError } from './LoadError'
import { pageFor } from './page-meta'
import { PeriodPicker } from './PeriodPicker'
import { SyncStatus } from './SyncStatus'

// How a page scrolls on phones (the classes are written out whole, so Tailwind finds them).
const SCROLLS_AS_COLUMN = 'max-lg:block max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:[overflow-anchor:none]'
// The content scrolls inside the page's own area, unless the screen is too short to keep the title in view.
const SCROLLS_WHEN_SHORT =
  'max-lg:[@media(max-height:480px)]:block max-lg:[@media(max-height:480px)]:overflow-y-auto max-lg:[@media(max-height:480px)]:overscroll-contain max-lg:[@media(max-height:480px)]:[overflow-anchor:none]'

/**
 * The title in the same place on every page, then the page. On phones, pages with tabs keep the title and
 * tabs in place and scroll only their content; others scroll as one column, or inside their own list.
 */
export function AppPage() {
  const { dashboard, activity, error, user, retry, lost, syncError, sync } = useSpending()
  const { pathname } = useLocation()
  const page = pageFor(pathname, user.name)
  // Nothing to choose a period for until there's something in it.
  const periodInTitle = page.period && !page.ownPeriod && dashboard !== null && !dashboard.empty

  return (
    // The router resets this per page (scrollToTopSelectors); no overflow-anchor, so swaps never drag it.
    <div
      data-page-scroller
      className={`flex h-full min-h-0 flex-col ${page.fixedOnPhone ? '' : page.headerStaysOnPhone ? SCROLLS_WHEN_SHORT : SCROLLS_AS_COLUMN}`}
    >
      <header className="shrink-0">
        <div
          className={`${FRAME} flex flex-wrap items-end justify-between gap-x-8 gap-y-2 px-5 pt-3.5 sm:px-7 lg:flex-nowrap lg:px-10 lg:pt-2.5 ${
            page.ownPeriod ? 'pb-5.5 phone-short:pb-4 lg:pb-3.5' : 'pb-4 sm:pb-5 lg:pb-8.5 lg:short:pb-4.5'
          } ${periodInTitle ? 'max-lg:flex-nowrap max-lg:items-baseline max-lg:gap-x-4' : ''}`}
        >
          <div className="min-w-0">
            <h1
              className={`truncate font-display leading-[1.1] font-normal tracking-tight text-ink lg:text-[3.25rem] lg:short:text-[2.75rem] ${
                page.ownPeriod ? 'text-[2rem] sm:text-[2.5rem]' : 'text-[1.75rem] sm:text-[2.25rem]'
              }`}
            >
              {page.short ? (
                <>
                  <span className="lg:hidden">{page.short}</span>
                  <span className="hidden lg:inline">{page.title}</span>
                </>
              ) : (
                page.title
              )}
            </h1>
            <SyncStatus quietOnPhone={!page.ownPeriod} />
          </div>
          {periodInTitle && <PeriodPicker bare className="shrink-0" />}
        </div>
      </header>

      <div className={`${FRAME} flex min-h-0 flex-1 flex-col`}>
        {!page.needsData ? (
          <Outlet />
        ) : error && !dashboard ? (
          <LoadError message={error} onRetry={retry} />
        ) : !dashboard ? (
          <FirstLoad activity={activity} />
        ) : (
          <>
            {lost.length > 0 && (
              <p
                role="status"
                className="mx-5 mb-3 shrink-0 rounded-control border border-warning/40 bg-warning-soft px-4 py-2 text-sm text-warning-text sm:mx-7 lg:mx-10"
              >
                Some saved items ({lost.join(', ')}) couldn’t be opened on this device and are left out for now. Nothing has
                been deleted.
              </p>
            )}
            {syncError && !error && (
              // The bank couldn't be reached: the page still works from what's on this device.
              <p
                role="status"
                className="mx-5 mb-3 shrink-0 rounded-control border border-border-light bg-surface px-4 py-2 text-sm text-foreground-secondary sm:mx-7 lg:mx-10"
              >
                {syncError}{' '}
                <button type="button" onClick={sync} className="inline-action font-medium text-ink underline">
                  Try again
                </button>
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="mx-5 mb-3 shrink-0 rounded-control border border-danger/30 bg-danger-soft px-4 py-2 text-sm text-danger-text sm:mx-7 lg:mx-10"
              >
                {error}{' '}
                <button type="button" onClick={retry} className="inline-action font-semibold underline">
                  Try again
                </button>
              </p>
            )}
            {/* Refetch keeps the frame: the last dashboard stays, dimmed, while the next one loads. */}
            <div
              aria-busy={activity !== null}
              className={`flex min-h-0 flex-1 flex-col transition-opacity duration-200 ${activity ? 'opacity-60' : ''}`}
            >
              <Outlet />
            </div>
          </>
        )}
      </div>
      {!page.ownPeriod && <div aria-hidden="true" className="shrink-0 lg:h-[clamp(0rem,3vh,2rem)]" />}
    </div>
  )
}
