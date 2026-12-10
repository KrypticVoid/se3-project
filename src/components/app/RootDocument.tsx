import { HeadContent, Scripts, useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { themeInitScript } from '~/lib/theme'
import { getLocale } from '~/paraglide/runtime.js'
import { AnalyticsConsent } from './AnalyticsConsent'

export function RootDocument({ children }: { children: ReactNode }) {
  const nonce = useRouter().options.ssr?.nonce
  return (
    // The theme script sets data-theme before React hydrates, so the attribute differs by design.
    <html lang={getLocale()} suppressHydrationWarning>
      <head>
        {/* It also adds the theme-color meta, so the chosen theme shows from the first paint. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <AnalyticsConsent />
        <Scripts />
      </body>
    </html>
  )
}
