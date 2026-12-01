import '@tanstack/react-start/server-only'
import {
  BACKED_UP_SETTINGS,
  backupSaveSchema,
  envelopeSchema,
  type BackedUpSetting,
  type BackupItem,
} from '~/lib/spending/schema'
import { store } from './auth-api.server'
import { currentSession, tokenHashOf } from './auth.server'
import { clientIp, limiter, RULES } from './rate-limit.server'
import { endedMessage, endedReason } from './session-events.server'
import type { AccountStore, BackupRecord } from './store.server'

/*
 * /api/backup: each account's own settings (budgets, goals, category changes,
 * transactions added by hand or imported, statements), so they follow the
 * customer to every device they sign in on.
 *
 * Only sealed envelopes come here, made in the browser with the account's data
 * key (src/lib/crypto/envelope.ts). This server never has that key, so it can't
 * open them, and each is bound to its account and setting, so it can't move one
 * to another account or setting unnoticed. Bank data isn't kept: the bank is its
 * source, and each device fetches it again.
 *
 * Every setting has a version. A save names the version it was made from; when
 * another device saved first, it's refused (409, with the current copies) and
 * the browser makes its change again on top of them instead of overwriting.
 *
 * The shared demo account has no backup: anyone can sign in to it, so its
 * changes stay on each device.
 */

/** Two full envelopes: an import saves its transactions and the statement list together. */
const MAX_BODY_BYTES = 3_200_000

function json(body: unknown, status = 200, retryAfter?: number) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (retryAfter) headers.set('Retry-After', String(retryAfter))
  return Response.json(body, { status, headers })
}

const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}, retryAfter?: number) =>
  json({ error: { code, message }, ...extra }, status, retryAfter)

const tooMany = (seconds: number) =>
  fail(429, 'rate_limited', 'Too many saves in a short time. Please try again in a few minutes.', {}, seconds)

const isSetting = (name: string): name is BackedUpSetting => (BACKED_UP_SETTINGS as readonly string[]).includes(name)

/** A stored record as the browser sees it; one that no longer parses is left out. */
function toItem(record: BackupRecord): BackupItem | null {
  if (!isSetting(record.name)) return null
  try {
    const envelope = envelopeSchema.parse(JSON.parse(record.envelope))
    return { name: record.name, version: record.version, envelope }
  } catch {
    return null
  }
}

async function current(s: AccountStore, userId: string) {
  const items = new Map<BackedUpSetting, BackupItem>()
  for (const record of await s.backups(userId)) {
    const item = toItem(record)
    if (item) items.set(item.name, item)
  }
  return items
}

/** "budgets.3,goals.0": the versions this device has. Anything unreadable counts as 0. */
function versionsHeld(have: string | null): Partial<Record<BackedUpSetting, number>> {
  const held: Partial<Record<BackedUpSetting, number>> = {}
  for (const part of (have ?? '').split(',').slice(0, BACKED_UP_SETTINGS.length)) {
    const [name = '', version = ''] = part.split('.')
    if (isSetting(name) && /^\d{1,10}$/.test(version)) held[name] = Number(version)
  }
  return held
}

const nothing = (name: BackedUpSetting): BackupItem => ({ name, version: 0, envelope: null })

export async function handleBackup(request: Request): Promise<Response> {
  const wait = limiter.take(`backup|address|${clientIp(request)}`, RULES.backupAddress)
  if (wait) return tooMany(wait)
  try {
    const s = await store()
    const active = await currentSession(s, request)
    if (!active) {
      // Say why when the session ended recently, so the device can tell the person.
      const reason = endedReason(tokenHashOf(request))
      return json({ error: { code: 'unauthorized', message: endedMessage(reason), ...(reason && { reason }) } }, 401)
    }
    const { user } = active
    const accountWait = limiter.take(`backup|account|${user.id}`, RULES.backupAccount)
    if (accountWait) return tooMany(accountWait)

    if (request.method === 'GET') {
      if (user.demo) {
        return json({ enabled: false, versions: Object.fromEntries(BACKED_UP_SETTINGS.map((n) => [n, 0])), items: [] })
      }
      const held = versionsHeld(new URL(request.url).searchParams.get('have'))
      const items = await current(s, user.id)
      const versions = Object.fromEntries(BACKED_UP_SETTINGS.map((n) => [n, items.get(n)?.version ?? 0]))
      // Only what differs from this device's copies; usually nothing.
      const differ = BACKED_UP_SETTINGS.filter((n) => (held[n] ?? 0) !== versions[n]).map((n) => items.get(n) ?? nothing(n))
      return json({ enabled: true, versions, items: differ })
    }

    if (request.method === 'PUT') {
      if (user.demo) return fail(403, 'demo_locked', 'The demo account isn’t backed up; changes stay on this device.')
      const length = Number(request.headers.get('content-length') ?? 0)
      if (length > MAX_BODY_BYTES) return fail(413, 'too_large', 'That’s too much to save at once.')
      const text = await request.text()
      if (text.length > MAX_BODY_BYTES) return fail(413, 'too_large', 'That’s too much to save at once.')
      let body: unknown
      try {
        body = JSON.parse(text)
      } catch {
        return fail(400, 'validation_error', 'That request wasn’t valid.')
      }
      const parsed = backupSaveSchema.safeParse(body)
      if (!parsed.success) return fail(400, 'validation_error', 'That request wasn’t valid.')

      const items = parsed.data.items
      const versions = await s.saveBackups(
        user.id,
        items.map((i) => ({ name: i.name, baseVersion: i.baseVersion, envelope: JSON.stringify(i.envelope) })),
        Date.now(),
      )
      if (!versions) {
        const now = await current(s, user.id)
        return fail(409, 'conflict', 'This was changed on another device first.', {
          current: items.map((i) => now.get(i.name) ?? nothing(i.name)),
        })
      }
      return json({ versions })
    }

    return fail(405, 'method_not_allowed', 'Not allowed.')
  } catch (error) {
    console.error('[backup]', request.method, error)
    return fail(500, 'server_error', 'Something went wrong on our side. Please try again.')
  }
}
