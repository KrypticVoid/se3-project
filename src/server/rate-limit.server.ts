import '@tanstack/react-start/server-only'

/*
 * Request limits for sign-in, kept in this process's memory. That's enough for
 * one server (the free plan runs one); several servers would need a shared
 * store such as Redis, or limits at the proxy in front of them.
 *
 * Limits per account stop password guessing against one person however many
 * addresses it comes from. Limits per address slow down someone trying many
 * accounts. The address comes from the proxy's headers (see clientIp), so it's
 * only as trustworthy as the proxy.
 */

export type Rule = { limit: number; windowMs: number }

const MINUTE = 60_000

export const RULES = {
  /** Wrong passwords or recovery codes for one account. */
  accountFailures: { limit: 10, windowMs: 15 * MINUTE },
  /** Sign-in and recovery attempts from one address, right or wrong. */
  addressAttempts: { limit: 40, windowMs: 15 * MINUTE },
  /** New accounts from one address. */
  registrations: { limit: 5, windowMs: 60 * MINUTE },
  /** Any auth request from one address. */
  addressRequests: { limit: 300, windowMs: 5 * MINUTE },
  /**
   * The quiet "still signed in?" stream and checks every open tab makes, from one
   * address. Kept apart from addressRequests, so a room full of people on one
   * network (or on the shared demo) can't use up the budget sign-in needs.
   */
  sessionWatch: { limit: 1200, windowMs: 5 * MINUTE },
  /** Ask ORORA: requests to the model for one account. A question that looks at data takes two to four. */
  chatAccount: { limit: 80, windowMs: 24 * 60 * MINUTE },
  /** Ask ORORA: requests to the model from one address, whichever account (the shared demo account included). */
  chatAddress: { limit: 120, windowMs: 24 * 60 * MINUTE },
  /** Backup reads and saves for one account: every change saves once, and each device checks in now and then. */
  backupAccount: { limit: 600, windowMs: 60 * MINUTE },
  /** Backup requests from one address, signed in or not. */
  backupAddress: { limit: 1200, windowMs: 60 * MINUTE },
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
    /** Counts one attempt. Returns the seconds to wait when the limit is already used up. */
    take(key: string, rule: Rule, now = Date.now()): number | null {
      const w = current(key, rule, now)
      if (w.count >= rule.limit) return Math.ceil((w.resetAt - now) / 1000)
      w.count += 1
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

/**
 * The visitor's address. Cloudflare (in front of Render) sets CF-Connecting-IP
 * itself; X-Forwarded-For is the fallback. Without either, every request shares
 * one bucket, which only makes the limits stricter.
 */
export function clientIp(request: Request) {
  const cf = request.headers.get('cf-connecting-ip')
  if (cf) return cf.trim()
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || 'local'
}
