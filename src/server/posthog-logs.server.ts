import '@tanstack/react-start/server-only'
import { PostHog } from 'posthog-node'

type LogAttributes = NonNullable<Parameters<PostHog['logger']['warn']>[1]>

const token = process.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN || import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN
const host = process.env.VITE_PUBLIC_POSTHOG_HOST || import.meta.env.VITE_PUBLIC_POSTHOG_HOST

let client: PostHog | null | undefined
let warned = false

function getClient() {
  if (client !== undefined) return client

  if (!token || !host) {
    if (process.env.NODE_ENV !== 'production' && !warned) {
      if (!token) {
        console.warn(
          'VITE_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_PUBLIC_POSTHOG_PROJECT_TOKEN is configured',
        )
      }
      if (!host) {
        console.warn(
          'VITE_PUBLIC_POSTHOG_HOST variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_PUBLIC_POSTHOG_HOST is configured',
        )
      }
      warned = true
    }
    client = null
    return client
  }

  client = new PostHog(token, {
    host,
    logs: { serviceName: 'orora-spending-insights' },
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
  })
  return client
}

export const posthogLog = {
  async warn(body: string, attributes: LogAttributes) {
    const posthog = getClient()
    if (!posthog) return
    posthog.logger.warn(body, attributes)
    await posthog.flush().catch(() => {})
  },
  async error(body: string, attributes: LogAttributes) {
    const posthog = getClient()
    if (!posthog) return
    posthog.logger.error(body, attributes)
    await posthog.flush().catch(() => {})
  },
}
