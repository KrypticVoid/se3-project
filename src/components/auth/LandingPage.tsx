import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { getRouteApi } from '@tanstack/react-router'
import { Icon, type IconName } from '~/components/ui/Icon'
import { Illustration } from '~/components/ui/Illustration'
import * as messages from '~/paraglide/messages.js'
import { AuthPanel } from './AuthPanel'
import { LandingGlimpse } from './LandingGlimpse'

const routeApi = getRouteApi('/')

const PROMISES: { icon: IconName; text: () => string }[] = [
  { icon: 'chart', text: messages.landing_feature_sorted_title },
  { icon: 'wallet', text: messages.landing_feature_budgets_title },
  { icon: 'lock', text: messages.landing_feature_private_title },
]

// Phones: the pitch and the form on the aurora, nothing boxed. Tablets: one centred column. From lg: the pitch and an example overview beside the form.
export function LandingPage() {
  const { auth: mode = 'signin' } = routeApi.useSearch()
  const signin = mode === 'signin'
  return (
    // On very short screens the content scrolls inside this panel, never the page.
    <div className="relative h-full overflow-hidden">
      {/* Only where it clears the frosted card, which would otherwise show it through. */}
      <Illustration name="hero-corner" width={520} height={400} className="absolute top-0 right-0 hidden w-[24rem] min-[1920px]:block" />
      <div className="scroll-area relative h-full">
        <div className="mx-auto grid min-h-full w-full max-w-6xl grid-cols-1 content-center items-center gap-6 px-6 py-5 sm:max-w-xl sm:gap-9 sm:px-6 short:py-3 lg:max-w-6xl lg:grid-cols-[1.1fr_1fr] lg:gap-x-20">
          {/* Phones give the longer forms the screen; screen readers keep the pitch. */}
          <section className={`animate-fade-up sm:text-center lg:text-left ${signin ? '' : 'max-sm:sr-only'}`}>
            <h1 className="font-display text-[2.375rem] leading-[1.05] font-normal tracking-tight text-ink sm:text-5xl lg:text-6xl lg:short:text-5xl">
              <ParaglideMessage message={messages.landing_title} markup={{ accent: ({ children }) => <span className="text-accent-text">{children}</span> }} />
            </h1>
            {/* Phones say it with the three promises instead. */}
            <p className={`mt-4 max-w-md text-lg leading-relaxed text-foreground-secondary max-sm:hidden sm:mx-auto lg:mx-0 ${signin ? '' : 'max-lg:hidden'}`}>
              {messages.landing_intro()}
            </p>
            <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-foreground-secondary sm:mt-5 sm:justify-center sm:gap-x-5 lg:justify-start">
              {PROMISES.map((promise) => (
                <li key={promise.icon} className="flex items-center gap-1.5">
                  <Icon name={promise.icon} className="size-4 text-accent-text" />
                  {promise.text()}
                </li>
              ))}
            </ul>
            {/* As wide as the heading's column, so the two line up. */}
            <LandingGlimpse className="mt-8 hidden animate-fade-up [animation-delay:160ms] lg:block short:mt-6" />
          </section>

          <div className="w-full max-w-md animate-fade-up justify-self-center [animation-delay:80ms] lg:justify-self-end">
            {/* Frosted from tablets up; on phones the form sits on the aurora itself. */}
            <div className="sm:rounded-card sm:border sm:border-glass-line sm:bg-glass sm:p-8 sm:shadow-[var(--shadow-card)] sm:backdrop-blur-md sm:short:px-6 sm:short:py-5">
              <AuthPanel />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
