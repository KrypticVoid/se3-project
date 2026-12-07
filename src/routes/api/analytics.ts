import { createFileRoute } from '@tanstack/react-router'

async function handle({ request }: { request: Request }) {
  const { handleAnalytics } = await import('~/server/analytics.server')
  return handleAnalytics(request)
}

export const Route = createFileRoute('/api/analytics')({
  server: { handlers: { GET: handle } },
})
