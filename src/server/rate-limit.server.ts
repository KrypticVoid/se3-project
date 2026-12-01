import '@tanstack/react-start/server-only'

// In memory, which suits one server (the free plan runs one); several would need a shared store.
// Per account-and-address limits stop guessing without letting one address lock someone out.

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

type Window = { count: number; resetAt: number }

export function createLimiter() {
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
    /** Counts `cost` against the limit, or returns the seconds to wait when it doesn't fit. */
    take(key: string, rule: Rule, now = Date.now(), cost = 1): number | null {
      const w = current(key, rule, now)
      if (w.count + cost > rule.limit) return Math.ceil((w.resetAt - now) / 1000)
      w.count += cost
      return null
    },
    /** Seconds to wait if the limit is used up, without counting anything. */
    blocked(key: string, rule: Rule, now = Date.now()): number | null {
      const w = windows.get(key)
      return w && w.resetAt > now && w.count >= rule.limit ? Math.ceil((w.resetAt - now) / 1000) : null
    },
    /** Counts one failure (for limits that only count failures). */
    fail(key: string, rule: Rule, now = Date.now()) {
      current(key, rule, now).count += 1
    },
    clear(key: string) {
      windows.delete(key)
    },
  }
}

export const limiter = createLimiter()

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
