# 2. Share rate limits between instances through Postgres

- **Status:** accepted
- **Date:** 2026-12-01
- **Code:** `src/server/rate-limit.server.ts`, `src/server/rate-limit.postgres.server.ts`

## Context

ORORA rate-limits sign-in guessing (per account and address, and per account across all addresses), sign-ups,
auth traffic per address, backup writes, and requests to the paid AI model (per account, per address and per
day for the whole server).

Those counts lived in a `Map` in each server process. That was right for one instance on Render's free plan,
but it had two gaps:

- **Several instances** (scaling out, or two running side by side during a zero-downtime deploy) would each
  count separately. Ten instances would allow ten times the guesses, and ten times the day's AI budget.
- **Every restart or deploy reset them.** The AI limits are the only cap on spend apart from the Anthropic
  Console. A crash loop, or a busy day of merges to `dev` (which deploys on every merge), would hand out a
  fresh daily allowance each time.

## Decision

When the accounts are in Postgres, the limits are too:

- One `UNLOGGED` table, `rate_limits (key, hits, reset_at)`. Unlogged means no write-ahead log, so writes are
  cheaper, and a database crash empties it, which only restarts some counters.
- **One atomic statement per check:**

  ```sql
  INSERT INTO rate_limits AS r (key, hits, reset_at) VALUES ($key, $cost, $now + $window)
  ON CONFLICT (key) DO UPDATE SET
    hits     = CASE WHEN r.reset_at <= $now THEN EXCLUDED.hits ELSE r.hits + EXCLUDED.hits END,
    reset_at = CASE WHEN r.reset_at <= $now THEN EXCLUDED.reset_at ELSE r.reset_at END
  WHERE r.reset_at <= $now OR r.hits + EXCLUDED.hits <= $limit
  RETURNING hits
  ```

  It starts a window, starts the next once the old one is over, or adds the cost if it fits. If the cost doesn't
  fit, the `WHERE` leaves the row as it is and nothing is returned, so a refused request isn't counted.
  Postgres takes a row lock for the upsert, so concurrent checks from any number of instances take turns.
  The test `store.postgres.test.ts` fires 30 concurrent checks from two connection pools at a limit of 10,
  and exactly 10 get through.
- Ended windows are swept at most every five minutes.
- **If Postgres can't be reached, each instance counts on its own memory** until it answers (and logs once).
  The alternatives are refusing every request, which would turn a database blip into an outage, or allowing
  every request, which would remove the limits exactly when something is wrong.
- With SQLite (one file on one disk, so one server) the limits stay in memory.
- Handlers only see one interface, `Limiter` (`take`, `blocked`, `fail`, `clear`). The same contract tests
  (`rate-limit.testing.ts`) run against both implementations.

The table is created inside the start-up migration's lock, because `CREATE TABLE IF NOT EXISTS` isn't safe
when two instances run it at the same moment. A test starts two instances at once to check this.

## Consequences

- Limits hold across instances and survive deploys and restarts.
- Each limited request costs one more small query (about 1 ms on Render's private network). Auth, backup
  and AI requests already go to the database, so the extra load is small.
- Windows are measured by the database's clock (`now()` in the same statement), not each instance's, so
  instances whose clocks disagree still agree on when a window starts and ends. A test runs one instance an
  hour fast and checks the window is still 60 s by the database's time. (The first version used each
  instance's own clock, which let skew stretch or shorten a window.)

## Alternatives considered

- **Redis.** It's the usual tool for this (an `INCR` with expiry), but it would be another paid service to run,
  secure and monitor. Postgres is already there and handles this load easily.
- **The proxy (Cloudflare or Render rate limiting).** It can limit per address, but it doesn't know accounts,
  so it can't do "10 wrong passwords per account and address", which is the limit that matters most.
- **Sliding windows or token buckets.** They're smoother, but fixed windows are simpler to reason about and to
  test, and a burst at a window boundary (at most twice the limit) is acceptable for these limits.
