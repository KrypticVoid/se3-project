import '@tanstack/react-start/server-only'
import type { Sql } from 'postgres'
import type { Limiter, Rule } from './rate-limit.server'

// Rate limits in Postgres, so every instance counts against the same numbers and a deploy doesn't
// hand out fresh allowances. Each check is one statement on one row: Postgres's row lock makes
// concurrent checks from several instances take turns, so a limit of 10 lets exactly 10 through.

/**
 * UNLOGGED: skipped by the write-ahead log, so cheaper to write. A database crash empties it (limits
 * start again), which is the right trade for counters that last minutes.
 */
export const RATE_LIMIT_SCHEMA = `
  CREATE UNLOGGED TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    hits BIGINT NOT NULL,
    reset_at BIGINT NOT NULL
  );
`

const SWEEP_EVERY_MS = 5 * 60_000

const secondsUntil = (resetAt: number, now: number) => Math.ceil((resetAt - now) / 1000)

export function postgresLimiter(sql: Sql): Limiter {
  let lastSweep = 0

  // Windows that have ended are only ever replaced, so clearing them now and then keeps the table small.
  function sweep(now: number) {
    if (now - lastSweep < SWEEP_EVERY_MS) return
    lastSweep = now
    void sql`DELETE FROM rate_limits WHERE reset_at <= ${now}`.catch((error: unknown) => console.error('[limits] sweep failed', error))
  }

  return {
    async take(key: string, rule: Rule, now = Date.now(), cost = 1) {
      const resetAt = now + rule.windowMs
      // Can never fit, so there's nothing to count.
      if (cost > rule.limit) return secondsUntil(resetAt, now)
      sweep(now)
      // Starts a window, starts the next one once it's over, or adds to it if the cost fits.
      // Otherwise the WHERE leaves the row alone and nothing is returned.
      const counted = await sql`
        INSERT INTO rate_limits AS r (key, hits, reset_at) VALUES (${key}, ${cost}, ${resetAt})
        ON CONFLICT (key) DO UPDATE SET
          hits = CASE WHEN r.reset_at <= ${now} THEN EXCLUDED.hits ELSE r.hits + EXCLUDED.hits END,
          reset_at = CASE WHEN r.reset_at <= ${now} THEN EXCLUDED.reset_at ELSE r.reset_at END
        WHERE r.reset_at <= ${now} OR r.hits + EXCLUDED.hits <= ${rule.limit}
        RETURNING hits`
      if (counted.length) return null
      const [held] = await sql`SELECT reset_at FROM rate_limits WHERE key = ${key}`
      return secondsUntil(held ? Number(held.reset_at) : resetAt, now)
    },

    async blocked(key: string, rule: Rule, now = Date.now()) {
      const [row] = await sql`SELECT hits, reset_at FROM rate_limits WHERE key = ${key}`
      if (!row) return null
      const resetAt = Number(row.reset_at)
      return resetAt > now && Number(row.hits) >= rule.limit ? secondsUntil(resetAt, now) : null
    },

    async fail(key: string, rule: Rule, now = Date.now()) {
      sweep(now)
      await sql`
        INSERT INTO rate_limits AS r (key, hits, reset_at) VALUES (${key}, 1, ${now + rule.windowMs})
        ON CONFLICT (key) DO UPDATE SET
          hits = CASE WHEN r.reset_at <= ${now} THEN 1 ELSE r.hits + 1 END,
          reset_at = CASE WHEN r.reset_at <= ${now} THEN EXCLUDED.reset_at ELSE r.reset_at END`
    },

    async clear(key: string) {
      await sql`DELETE FROM rate_limits WHERE key = ${key}`
    },
  }
}
