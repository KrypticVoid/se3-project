import { createFileRoute } from '@tanstack/react-router'

// Liveness and readiness in one: 200 when the server secret is usable and the
// accounts database answers, 503 with the reason (never a secret) when not.
// Also says whether Ask ORORA has a model (never which key), and where feature
// flags come from (PostHog, and whether its rules have arrived; or ORORA_FLAGS).
export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: async () => {
        const [{ secretStatus }, { store }, { storeDescription }, { chatStatus }, { flagStatus }] = await Promise.all([
          import('~/server/secret.server'),
          import('~/server/auth-api.server'),
          import('~/server/store.server'),
          import('~/server/chat.server'),
          import('~/server/flags.server'),
        ])
        const secret = secretStatus()
        let accounts = 'ready'
        try {
          const s = await store()
          await s.countSessions('usr_health', Date.now())
        } catch (error) {
          console.error('[health] accounts database', error)
          accounts = 'unreachable'
        }
        const ok = secret.ok && accounts === 'ready'
        return Response.json(
          {
            ok,
            secret: secret.ok ? 'ready' : secret.reason,
            accounts,
            database: storeDescription().split(':')[0],
            // Optional: the app works without it, so it never fails the check.
            ai: chatStatus().available ? 'ready' : 'off',
            flags: flagStatus(),
          },
          { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
        )
      },
    },
  },
})
