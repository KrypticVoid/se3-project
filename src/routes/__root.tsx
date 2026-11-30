/// <reference types="vite/client" />
import { useEffect, useRef, type ReactNode } from 'react'
import {
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useLocation,
  useRouter,
  type ErrorComponentProps,
} from '@tanstack/react-router'
import appCss from '~/styles/app.css?url'
import Header from '~/components/ui/Header'
import Illustration from '~/components/ui/Illustration'
import { PostHogProvider, usePostHog } from '@posthog/react'
import { useAuth } from '~/hooks/useAuth'
import { themeInitScript } from '~/lib/theme'

const posthogToken = import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN
const posthogHost = import.meta.env.VITE_PUBLIC_POSTHOG_HOST

if (typeof window !== 'undefined' && import.meta.env.DEV) {
  if (!posthogToken) {
    console.error(
      'VITE_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_PUBLIC_POSTHOG_PROJECT_TOKEN is configured',
    )
  }
  if (!posthogHost) {
    console.error(
      'VITE_PUBLIC_POSTHOG_HOST variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_PUBLIC_POSTHOG_HOST is configured',
    )
  }
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'color-scheme', content: 'light dark' },
      { title: 'ORORA Bank — Spending insights' },
      {
        name: 'description',
        content: 'See where your money goes: categories, trends, budgets and subscriptions, encrypted on your device.',
      },
    ],
    links: [
      // Preload the latin DM Sans subset: it renders the header wordmark and most UI text.
      { rel: 'preload', href: '/fonts/dm-sans-normal-latin.woff2', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'stylesheet', href: appCss },
      // sizes="32x32" on the PNG lets browsers that support SVG favicons prefer the SVG.
      { rel: 'icon', href: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      { rel: 'manifest', href: '/site.webmanifest' },
    ],
  }),

  shellComponent: RootDocument,
  component: RootLayout,
  notFoundComponent: NotFound,
  errorComponent: RootError,
})

function RootError({ reset }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <div role="alert" className="mx-auto flex h-dvh w-full max-w-6xl flex-col justify-center px-4 sm:px-6">
      <Illustration name="compass" className="mb-2 -ml-4 w-36" />
      <h1 className="font-display text-3xl font-bold text-ink">Something went wrong</h1>
      <p className="mt-2 text-foreground-secondary">This page hit an error. Please try again.</p>
      <button
        type="button"
        className="btn btn-primary mt-6 self-start px-5"
        onClick={() => {
          reset()
          void router.invalidate()
        }}
      >
        Try again
      </button>
    </div>
  )
}

function RootLayout() {
  const { pathname } = useLocation()
  // The signed-in app brings its own shell (masthead and, on phones, a bottom bar).
  if (pathname.startsWith('/dashboard')) return <Outlet />
  return (
    // Exactly one viewport tall: pages fit inside <main>, and only inner panels scroll.
    <div className="grid h-dvh grid-rows-[auto_1fr] overflow-hidden">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <Header />
      {/* relative: absolutely positioned descendants stay inside the clipped area, so the document can't grow. */}
      <main id="main" className="relative min-h-0 min-w-0 overflow-hidden">
        <Outlet />
      </main>
    </div>
  )
}

function NotFound() {
  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col justify-center px-4 sm:px-6">
      <Illustration name="compass" className="mb-2 -ml-4 w-36" />
      <h1 className="font-display text-3xl font-bold text-ink">Page not found</h1>
      <p className="mt-2 text-foreground-secondary">The page you're looking for doesn't exist or has moved.</p>
      <Link to="/" className="btn btn-primary mt-6 self-start px-5">
        Back to home
      </Link>
    </div>
  )
}

function PostHogIdentity() {
  const auth = useAuth()
  const posthog = usePostHog()
  const previousUserId = useRef<string | null>(null)
  const user = auth.status === 'authenticated' ? auth.user : null

  useEffect(() => {
    if (auth.status === 'unknown') return

    if (!user) {
      if (previousUserId.current) posthog.reset()
      previousUserId.current = null
      return
    }

    if (previousUserId.current && previousUserId.current !== user.id) {
      posthog.reset()
    }

    posthog.identify(user.id, {
      email: user.email,
      name: user.name,
    })
    previousUserId.current = user.id
  }, [auth.status, posthog, user])

  return null
}

function RootDocument({ children }: { children: ReactNode }) {
  const nonce = useRouter().options.ssr?.nonce
  return (
    // The theme script sets data-theme before React hydrates, so the attribute differs by design.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* The theme script also adds the theme-color meta, so it matches the chosen theme from the first paint. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <HeadContent />
      </head>
      <body>
        {posthogToken && posthogHost ? (
          <PostHogProvider
            apiKey={posthogToken}
            options={{
              api_host: posthogHost,
              capture_exceptions: {
                capture_unhandled_errors: true,
                capture_unhandled_rejections: true,
                capture_console_errors: false,
              },
              debug: import.meta.env.DEV,
            }}
          >
            <PostHogIdentity />
            {children}
          </PostHogProvider>
        ) : (
          children
        )}
        <Scripts />
      </body>
    </html>
  )
}
