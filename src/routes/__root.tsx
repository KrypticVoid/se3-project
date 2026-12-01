/// <reference types="vite/client" />
import { createRootRoute } from '@tanstack/react-router'
import { NotFound } from '~/components/app/NotFound'
import { RootDocument } from '~/components/app/RootDocument'
import { RootError } from '~/components/app/RootError'
import { RootLayout } from '~/components/app/RootLayout'
import appCss from '~/styles/app.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      // resizes-content keeps sheet footers above Android's keyboard; viewport-fit=cover reaches the notch.
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content' },
      { name: 'color-scheme', content: 'light dark' },
      { title: 'ORORA Bank — Spending insights' },
      {
        name: 'description',
        content: 'See where your money goes: categories, trends, budgets and subscriptions, encrypted on your device.',
      },
    ],
    links: [
      // The latin DM Sans subset renders the header wordmark and most UI text.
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
