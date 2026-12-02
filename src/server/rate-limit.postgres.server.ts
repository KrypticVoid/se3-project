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

  /**
   * The time a window is measured by: the database's clock, so every instance agrees on when a window
   * starts and ends whatever its own clock says. now() is fixed for the whole statement, so each use
   * below reads the same instant. Tests pass a time of their own instead.
   */
  const clock = (now: number | undefined) => (now === undefined ? sql`(EXTRACT(EPOCH FROM now()) * 1000)::bigint` : sql`${now}::bigint`)

  // Windows that have ended are only ever replaced, so clearing them now and then keeps the table small.
  // (Only how often this runs is the instance's own business.)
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
      // Starts a window, starts the next one once it's over, or adds to it if the cost fits.
      // Otherwise the WHERE leaves the row alone and nothing is returned.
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
