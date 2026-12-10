import { createFileRoute } from '@tanstack/react-router'

// 200 when the server secret and the accounts database are ready; 503 with the reason (never a secret).
export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: async () => {
        const [{ secretStatus }, { store }, { storeDescription }, { chatStatus }, { flagStatus }, { analyticsSetup }, { liveBankStatus }] = await Promise.all([
          import('~/server/secret.server'),
          import('~/server/auth-api.server'),
          import('~/server/store.server'),
          import('~/server/chat.server'),
          import('~/server/flags.server'),
          import('~/server/analytics.server'),
          import('~/server/bank.server'),
        ])
        const secret = secretStatus()
        let accounts = 'ready'
        try {
          const accountStore = await store()
          await accountStore.countSessions('usr_health', Date.now())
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
            analytics: analyticsSetup() ? 'on' : 'off',
            // Whether accounts with the live-bank flag can reach a real bank; the simulated one always works.
            liveBank: liveBankStatus(),
          },
          { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
        )
      },
    },
  },
})
