import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { getRouteApi } from '@tanstack/react-router'
import { Card } from '~/components/ui/Card'
import { Illustration, type IllustrationName } from '~/components/ui/Illustration'
import * as messages from '~/paraglide/messages.js'
import { AuthPanel } from './AuthPanel'

const routeApi = getRouteApi('/')

const FEATURES: { illustration: IllustrationName; title: () => string; body: () => string }[] = [
  { illustration: 'receipt', title: messages.landing_feature_sorted_title, body: messages.landing_feature_sorted_body },
  { illustration: 'jar', title: messages.landing_feature_budgets_title, body: messages.landing_feature_budgets_body },
  { illustration: 'padlock', title: messages.landing_feature_private_title, body: messages.landing_feature_private_body },
]

// Tablets stack pitch, form and features in one centred column; from lg the form sits beside them.
export function LandingPage() {
  const { auth: mode = 'signin' } = routeApi.useSearch()
  const signin = mode === 'signin'
  return (
    // On very short screens the content scrolls inside this panel, never the page.
    <div className="relative h-full overflow-hidden">
      <Illustration
        name="hero-corner"
        width={520}
        height={400}
        className="absolute top-0 right-0 hidden w-[min(38vw,27rem)] xl:block"
      />
      <div className="scroll-area relative h-full">
        <div className="mx-auto grid min-h-full w-full max-w-6xl grid-cols-1 content-center items-center gap-6 px-4 py-6 sm:max-w-2xl sm:gap-8 sm:px-6 short:py-4 lg:max-w-6xl lg:grid-cols-[1.15fr_1fr] lg:gap-x-16 lg:gap-y-10">
          {/* Phones give the longer forms the screen; screen readers keep the pitch. */}
          <section className={`animate-fade-up sm:text-center lg:col-start-1 lg:row-start-1 lg:self-end lg:text-left ${signin ? '' : 'max-sm:sr-only'}`}>
            <h1 className="font-display text-4xl leading-[1.05] font-normal tracking-tight text-ink sm:text-5xl lg:text-6xl">
              <ParaglideMessage
                message={messages.landing_title}
                markup={{ accent: ({ children }) => <span className="text-accent-text">{children}</span> }}
              />
            </h1>
            <p
              className={`mt-3 max-w-lg text-base text-foreground-secondary max-sm:hidden sm:mx-auto sm:mt-5 sm:text-lg lg:mx-0 ${signin ? '' : 'max-lg:hidden'}`}
            >
              {messages.landing_intro()}
            </p>
          </section>

          <div className="w-full max-w-md animate-fade-up justify-self-center [animation-delay:80ms] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:justify-self-end">
            <Card className="p-6 sm:p-8 sm:short:p-6">
              <AuthPanel />
            </Card>
          </div>

          {/* Below the form on tablets, and only when there's height for it. */}
          <ul
            className={`hidden animate-fade-up gap-5 [animation-delay:120ms] lg:col-start-1 lg:row-start-2 lg:grid lg:grid-cols-3 lg:self-start ${
              signin ? 'sm:[@media(min-height:1260px)]:grid sm:[@media(min-height:1260px)]:grid-cols-3' : ''
            }`}
          >
            {FEATURES.map((feature) => (
              <li key={feature.illustration} className="flex flex-col items-center gap-1 text-center lg:items-start lg:text-left">
                <Illustration name={feature.illustration} className="-mb-1 w-20 shrink-0 lg:-ml-2" />
                <div>
                  <h2 className="font-display text-base font-medium text-ink">{feature.title()}</h2>
                  <p className="mt-0.5 text-sm text-foreground-secondary">{feature.body()}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
