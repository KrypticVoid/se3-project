import '@tanstack/react-start/server-only'
import type { Sql } from 'postgres'
import type { SessionBus } from './session-events.server'

// Session endings, told to every instance with Postgres LISTEN/NOTIFY. A notification reaches every
// connection listening on the channel, this instance's included, once the sender's transaction commits.
// Nothing is stored: an instance that isn't listening at that moment (restarting, reconnecting) misses
// it, and its streams find out at their next database check instead (within two minutes).

const CHANNEL = 'orora_sessions_ended'

/** NOTIFY payloads must stay under 8000 bytes; a hash is 64 characters plus quotes and a comma. */
const HASHES_PER_MESSAGE = 100

export function postgresSessionBus(sql: Sql): SessionBus {
  return {
    async publish(message) {
      for (let i = 0; i < message.tokenHashes.length; i += HASHES_PER_MESSAGE) {
        const part = { ...message, tokenHashes: message.tokenHashes.slice(i, i + HASHES_PER_MESSAGE) }
        await sql.notify(CHANNEL, JSON.stringify(part))
      }
    },
    async subscribe(onMessage) {
      // A dedicated connection, re-established (and re-listened) by postgres.js after it drops.
      const listener = await sql.listen(CHANNEL, (payload) => onMessage(payload))
      return () => listener.unlisten()
    },
  }
}
