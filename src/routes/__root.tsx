/// <reference types="vite/client" />
import type { ReactNode } from 'react'
import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router'

// The root route owns the full HTML document, which is what makes this full-document SSR (not just a hydrated <div>).
export const Route = createRootRoute({
  // `head` is merged across matched routes and rendered by <HeadContent /> on the server.
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'ORORA Bank — Branch Locator' },
    ],
  }),
  // shellComponent always SSRs, even when a child route opts out with `ssr: false`.
  shellComponent: RootDocument,
  component: Outlet,
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        {/* Injects the client bundle + dehydrated router state needed for hydration. */}
        <Scripts />
      </body>
    </html>
  )
}
