import '@tanstack/react-start/server-only'
import { accountStore } from './store.server'

// Fixed windows per key. With Postgres, every instance counts in one table (rate-limit.postgres.server.ts),
// so several servers share one limit and a restart or deploy forgets nothing. With SQLite (one server,
// one disk) they're kept in memory. Per account-and-address limits stop guessing without letting one
// address lock someone out. See docs/adr/0002-shared-rate-limits.md.

export type Rule = { limit: number; windowMs: number }

const MINUTE = 60_000

export const RULES = {
  /** Wrong passwords or recovery codes for one account from one address. */
  accountAddressFailures: { limit: 10, windowMs: 15 * MINUTE },
  /** From every address; one is stopped well before this (40 an hour), so it can't lock anyone out. */
  accountFailures: { limit: 100, windowMs: 60 * MINUTE },
  /** Sign-in and recovery attempts from one address, right or wrong. */
  addressAttempts: { limit: 40, windowMs: 15 * MINUTE },
  /** New accounts from one address. */
  registrations: { limit: 5, windowMs: 60 * MINUTE },
  /** Any auth request from one address. */
  addressRequests: { limit: 300, windowMs: 5 * MINUTE },
  /** Session stream and checks, apart from addressRequests so a shared network can't starve sign-in. */
  sessionWatch: { limit: 1200, windowMs: 5 * MINUTE },
  /** Model requests per account; a question that looks at data takes two to four. */
  chatAccount: { limit: 80, windowMs: 24 * 60 * MINUTE },
  /** Model requests per address, whichever account (the shared demo included). */
  chatAddress: { limit: 120, windowMs: 24 * 60 * MINUTE },
  /** Every change saves once, and each device checks in now and then. */
  backupAccount: { limit: 600, windowMs: 60 * MINUTE },
  /** Backup requests from one address, signed in or not. */
  backupAddress: { limit: 1200, windowMs: 60 * MINUTE },
  backupAddressBytes: { limit: 64 * 1024 * 1024, windowMs: 24 * 60 * MINUTE },
} satisfies Record<string, Rule>

/**
 * The same four operations whether the counts live in memory or in Postgres. `now` is for tests: without it,
 * memory uses this server's clock (there's only one), and Postgres the database's (so instances agree).
 */
export interface Limiter {
  /** Counts `cost` against the limit, or returns the seconds to wait when it doesn't fit (counting nothing). */
  take(key: string, rule: Rule, now?: number, cost?: number): Promise<number | null>
  /** Seconds to wait if the limit is used up, without counting anything. */
  blocked(key: string, rule: Rule, now?: number): Promise<number | null>
  /** Counts one failure (for limits that only count failures). */
  fail(key: string, rule: Rule, now?: number): Promise<void>
  clear(key: string): Promise<void>
}

/** Seconds until a window that ends at `resetAt` is over. */
export const secondsUntil = (resetAt: number, now: number) => Math.ceil((resetAt - now) / 1000)

type Window = { count: number; resetAt: number }

/** One process's counts. Right for one server; each of several would count on its own. */
export function memoryLimiter(): Limiter {
  const windows = new Map<string, Window>()

  function current(key: string, rule: Rule, now: number): Window {
    let w = windows.get(key)
    if (!w || w.resetAt <= now) {
      w = { count: 0, resetAt: now + rule.windowMs }
      windows.set(key, w)
      if (windows.size > 50_000) sweep(now)
    }
    return w
  }

  function sweep(now: number) {
    for (const [key, w] of windows) if (w.resetAt <= now) windows.delete(key)
  }

  return {
    async take(key, rule, now = Date.now(), cost = 1) {
      const w = current(key, rule, now)
      if (w.count + cost > rule.limit) return secondsUntil(w.resetAt, now)
      w.count += cost
      return null
    },
    async blocked(key, rule, now = Date.now()) {
      const w = windows.get(key)
      return w && w.resetAt > now && w.count >= rule.limit ? secondsUntil(w.resetAt, now) : null
    },
    async fail(key, rule, now = Date.now()) {
      current(key, rule, now).count += 1
    },
    async clear(key) {
      windows.delete(key)
    },
  }
}

// While the shared store can't be reached, this process counts on its own rather than refusing
// every request (or letting every request through).
const local = memoryLimiter()
let warned = false

async function backing(): Promise<Limiter> {
  if (!process.env.DATABASE_URL) return local
  try {
    return (await accountStore()).sharedLimiter ?? local
  } catch {
    return local
  }
}

/** Runs `count` on the shared limiter, or on this process's own if the shared one fails. */
async function withLimiter<T>(count: (limiter: Limiter) => Promise<T>): Promise<T> {
  const limiter = await backing()
  if (limiter === local) return count(local)
  try {
    return await count(limiter)
  } catch (error) {
    if (!warned) {
      warned = true
      console.error('[limits] the shared rate limits are unreachable; counting in this process until they answer', error)
    }
    return count(local)
  }
}

/** The limiter every handler uses: shared through Postgres when the accounts are there, else in memory. */
export const limiter: Limiter = {
  take: (key, rule, now, cost) => withLimiter((l) => l.take(key, rule, now, cost)),
  blocked: (key, rule, now) => withLimiter((l) => l.blocked(key, rule, now)),
  fail: (key, rule, now) => withLimiter((l) => l.fail(key, rule, now)),
  clear: (key) => withLimiter((l) => l.clear(key)),
}

// Proxy headers are trusted only behind a proxy that sets them (Render); elsewhere they're forgeable.
const trustsProxy = () => (process.env.ORORA_TRUST_PROXY ? process.env.ORORA_TRUST_PROXY === 'true' : Boolean(process.env.RENDER))

export function clientIp(request: Request) {
  if (trustsProxy()) {
    const cf = request.headers.get('cf-connecting-ip')
    if (cf) return cf.trim()
    const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    if (forwarded) return forwarded
  }
  return (request as Request & { ip?: string }).ip ?? 'local'
}
