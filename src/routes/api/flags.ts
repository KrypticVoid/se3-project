import { createFileRoute } from '@tanstack/react-router'

// Feature flags for the signed-in account (src/server/flags.server.ts).
async function handle({ request }: { request: Request }) {
  const { handleFlags } = await import('~/server/flags.server')
  return handleFlags(request)
}

export const Route = createFileRoute('/api/flags')({
  server: { handlers: { GET: handle } },
})
