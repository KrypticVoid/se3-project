import { createFileRoute } from '@tanstack/react-router'

// Liveness and readiness in one: 200 when the vault can seal and open data,
// 503 with the reason (never the secret) when its configuration is missing or unsafe.
export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: async () => {
        const { vaultStatus } = await import('~/server/vault.server')
        const vault = vaultStatus()
        return Response.json(
          { ok: vault.ok, vault: vault.ok ? 'ready' : vault.reason },
          { status: vault.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
        )
      },
    },
  },
})
