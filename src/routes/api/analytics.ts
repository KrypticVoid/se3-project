import { createFileRoute } from '@tanstack/react-router'

// Where the browser sends analytics, once a visitor allows it (src/server/analytics.server.ts).
async function handle({ request }: { request: Request }) {
  const { handleAnalytics } = await import('~/server/analytics.server')
  return handleAnalytics(request)
}

export const Route = createFileRoute('/api/analytics')({
  server: { handlers: { GET: handle } },
})
