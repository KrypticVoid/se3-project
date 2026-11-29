import { createFileRoute } from '@tanstack/react-router'

// Accounts and sessions: every /api/auth/* request goes to one small router.
async function handle({ request, params }: { request: Request; params: { _splat?: string } }) {
  const { handleAuth } = await import('~/server/auth-api.server')
  return handleAuth(request, params._splat ?? '')
}

export const Route = createFileRoute('/api/auth/$')({
  server: { handlers: { GET: handle, POST: handle, PATCH: handle, DELETE: handle } },
})
