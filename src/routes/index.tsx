import { createFileRoute } from '@tanstack/react-router'

// File path = URL path: this file is `/`. Default SSR mode (`ssr: true`) suits a static, SEO-friendly landing page.
export const Route = createFileRoute('/')({
  component: () => null,
})
