import { getRouteApi } from '@tanstack/react-router'
import { Card } from '~/components/ui/Card'
import { Illustration, type IllustrationName } from '~/components/ui/Illustration'
import { AuthPanel } from './AuthPanel'

const routeApi = getRouteApi('/')

const FEATURES: { illustration: IllustrationName; title: string; body: string }[] = [
  {
    illustration: 'receipt',
    title: 'Every rand, sorted',
    body: 'Card swipes and debit orders grouped into clear categories you can adjust.',
  },
  {
    illustration: 'jar',
    title: 'Budgets that keep up',
    body: 'Monthly limits with a month-end forecast, suggested from your own history.',
  },
  {
    illustration: 'padlock',
    title: 'Private by design',
    body: 'Your data is encrypted on this device with a key only your password unlocks. Not even ORORA can read it.',
  },
]

export function LandingPage() {
  const { auth: mode = 'signin' } = routeApi.useSearch()
  return (
    // On very short screens the content scrolls inside this panel, never the page.
    <div className="relative h-full overflow-hidden">
      <Illustration
        name="hero-corner"
        width={520}
        height={400}
        className="absolute top-0 right-0 hidden w-[min(38vw,27rem)] lg:block"
      />
      <div className="scroll-area relative h-full">
        <div className="mx-auto grid min-h-full w-full max-w-6xl grid-cols-1 content-center items-center gap-6 px-4 py-6 sm:gap-10 sm:px-6 short:py-4 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
          {/* Phones give the longer forms the screen; screen readers keep the pitch. */}
          <section className={`animate-fade-up ${mode === 'signin' ? '' : 'max-sm:sr-only'}`}>
            <p className="mb-4 flex items-center gap-2 text-sm text-accent-text">
              <span className="size-2 rounded-full bg-accent-text" aria-hidden="true" />
              Spending insights
            </p>
            <h1 className="font-display text-4xl leading-[1.05] font-normal tracking-tight text-ink sm:text-5xl lg:text-6xl">
              See where your money <span className="text-accent-text">really goes</span>
            </h1>
            <p className="mt-3 max-w-lg text-base text-foreground-secondary max-sm:hidden sm:mt-5 sm:text-lg">
              ORORA turns your account activity into plain answers: what you spend on, what changed, which subscriptions
              crept up, and whether you’re on track this month.
            </p>

            <ul className="mt-10 hidden gap-5 sm:grid sm:grid-cols-3">
              {FEATURES.map((feature) => (
                <li key={feature.title} className="flex gap-3 sm:flex-col sm:gap-1">
                  <Illustration name={feature.illustration} className="-ml-2 w-20 shrink-0 sm:-mb-1" />
                  <div>
                    <h2 className="font-display text-base font-medium text-ink">{feature.title}</h2>
                    <p className="mt-0.5 text-sm text-foreground-secondary">{feature.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <div className="w-full max-w-md animate-fade-up [animation-delay:80ms] lg:justify-self-end">
            <Card className="p-6 sm:p-8 sm:short:p-6">
              <AuthPanel />
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
