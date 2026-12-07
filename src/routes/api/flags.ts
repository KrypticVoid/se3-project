import { createFileRoute } from '@tanstack/react-router'

async function handle({ request }: { request: Request }) {
  const { handleFlags } = await import('~/server/flags.server')
  return handleFlags(request)
}

export const Route = createFileRoute('/api/flags')({
  server: { handlers: { GET: handle } },
})
