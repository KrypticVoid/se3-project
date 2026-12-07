import '@tanstack/react-start/server-only'
import type { Sql } from 'postgres'
import type { Limiter, Rule } from './rate-limit.server'

// Shared limits in Postgres: one single-row statement per check, so row locks let exactly the limit through.

/** UNLOGGED: cheaper writes; a crash only resets counters that last minutes. */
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

  /** The database's clock, so instances agree on windows; now() is fixed per statement. Tests pass their own. */
  const clock = (now: number | undefined) => (now === undefined ? sql`(EXTRACT(EPOCH FROM now()) * 1000)::bigint` : sql`${now}::bigint`)

  // Ended windows are only ever replaced, so clearing them now and then keeps the table small.
  function sweep(now: number | undefined) {
    const local = Date.now()
    if (local - lastSweep < SWEEP_EVERY_MS) return
    lastSweep = local
    void sql`DELETE FROM rate_limits WHERE reset_at <= ${clock(now)}`.catch((error: unknown) => console.error('[limits] sweep failed', error))
  }

  return {
    async take(key: string, rule: Rule, now?: number, cost = 1) {
      // Can never fit, so there's nothing to count.
      if (cost > rule.limit) return Math.ceil(rule.windowMs / 1000)
      sweep(now)
      const at = clock(now)
      // Starts, restarts or adds to the window when the cost fits; otherwise the WHERE leaves the row alone.
      const counted = await sql`
        INSERT INTO rate_limits AS r (key, hits, reset_at) VALUES (${key}, ${cost}, ${at} + ${rule.windowMs})
        ON CONFLICT (key) DO UPDATE SET
          hits = CASE WHEN r.reset_at <= ${at} THEN EXCLUDED.hits ELSE r.hits + EXCLUDED.hits END,
          reset_at = CASE WHEN r.reset_at <= ${at} THEN EXCLUDED.reset_at ELSE r.reset_at END
        WHERE r.reset_at <= ${at} OR r.hits + EXCLUDED.hits <= ${rule.limit}
        RETURNING hits`
      if (counted.length) return null
      const [held] = await sql`SELECT reset_at, ${at} AS now FROM rate_limits WHERE key = ${key}`
      return held ? secondsUntil(Number(held.reset_at), Number(held.now)) : Math.ceil(rule.windowMs / 1000)
    },

    async blocked(key: string, rule: Rule, now?: number) {
      const [row] = await sql`SELECT hits, reset_at, ${clock(now)} AS now FROM rate_limits WHERE key = ${key}`
      if (!row) return null
      const [resetAt, at] = [Number(row.reset_at), Number(row.now)]
      return resetAt > at && Number(row.hits) >= rule.limit ? secondsUntil(resetAt, at) : null
    },

    async fail(key: string, rule: Rule, now?: number) {
      sweep(now)
      const at = clock(now)
      await sql`
        INSERT INTO rate_limits AS r (key, hits, reset_at) VALUES (${key}, 1, ${at} + ${rule.windowMs})
        ON CONFLICT (key) DO UPDATE SET
          hits = CASE WHEN r.reset_at <= ${at} THEN 1 ELSE r.hits + 1 END,
          reset_at = CASE WHEN r.reset_at <= ${at} THEN EXCLUDED.reset_at ELSE r.reset_at END`
    },

    async clear(key: string) {
      await sql`DELETE FROM rate_limits WHERE key = ${key}`
    },
  }
}
