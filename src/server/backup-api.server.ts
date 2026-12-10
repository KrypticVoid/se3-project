import '@tanstack/react-start/server-only'
import {
  BACKED_UP_SETTINGS,
  backupSaveSchema,
  envelopeSchema,
  type BackedUpSetting,
  type BackupItem,
} from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import { store } from './auth-api.server'
import { currentSession, tokenHashOf } from './auth.server'
import { readBody, saysJson } from './body.server'
import { clientIp, limiter, RULES } from './rate-limit.server'
import { endedMessage, endedReason } from './session-events.server'
import type { AccountStore, BackupRecord } from './store.server'

// Sealed envelopes only; a save names its base version and gets a 409 with the current copies if stale.

/** Two full envelopes: an import saves its transactions and the statement list together. */
const MAX_BODY_BYTES = 3_200_000
const MAX_ACCOUNT_BYTES = 8 * 1024 * 1024

function json(body: unknown, status = 200, retryAfter?: number) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (retryAfter) headers.set('Retry-After', String(retryAfter))
  return Response.json(body, { status, headers })
}

const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}, retryAfter?: number) =>
  json({ error: { code, message }, ...extra }, status, retryAfter)

const tooMany = (seconds: number) =>
  fail(429, 'rate_limited', messages.error_rate_limited_saves(), {}, seconds)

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

async function current(accountStore: AccountStore, userId: string) {
  const items = new Map<BackedUpSetting, BackupItem>()
  for (const record of await accountStore.backups(userId)) {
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
  const wait = await limiter.take(`backup|address|${clientIp(request)}`, RULES.backupAddress)
  if (wait) return tooMany(wait)
  try {
    const accountStore = await store()
    const active = await currentSession(accountStore, request)
    if (!active) {
      // Say why when the session ended recently, so the device can tell the person.
      const reason = endedReason(tokenHashOf(request))
      return json({ error: { code: 'unauthorized', message: endedMessage(reason), ...(reason && { reason }) } }, 401)
    }
    const { user } = active
    const accountWait = await limiter.take(`backup|account|${user.id}`, RULES.backupAccount)
    if (accountWait) return tooMany(accountWait)

    if (request.method === 'GET') {
      if (user.demo) {
        return json({ enabled: false, versions: Object.fromEntries(BACKED_UP_SETTINGS.map((name) => [name, 0])), items: [] })
      }
      const held = versionsHeld(new URL(request.url).searchParams.get('have'))
      const items = await current(accountStore, user.id)
      const versions = Object.fromEntries(BACKED_UP_SETTINGS.map((name) => [name, items.get(name)?.version ?? 0]))
      // Only what differs from this device's copies; usually nothing.
      const differ = BACKED_UP_SETTINGS.filter((name) => (held[name] ?? 0) !== versions[name]).map((name) => items.get(name) ?? nothing(name))
      return json({ enabled: true, versions, items: differ })
    }

    if (request.method === 'PUT') {
      if (user.demo) return fail(403, 'demo_locked', messages.error_backup_demo())
      if (!saysJson(request)) return fail(415, 'unsupported_type', messages.error_request_invalid())
      const text = await readBody(request, MAX_BODY_BYTES)
      if (text === null) return fail(413, 'too_large', messages.error_backup_too_large())
      let body: unknown
      try {
        body = JSON.parse(text)
      } catch {
        return fail(400, 'validation_error', messages.error_request_invalid())
      }
      const parsed = backupSaveSchema.safeParse(body)
      if (!parsed.success) return fail(400, 'validation_error', messages.error_request_invalid())

      // Each setting with its envelope as the text that's stored.
      const items = parsed.data.items.map((item) => ({ ...item, stored: JSON.stringify(item.envelope) }))
      const incoming = items.reduce((total, item) => total + item.stored.length, 0)
      const kept = (await accountStore.backups(user.id)).filter((record) => !items.some((item) => item.name === record.name))
      if (kept.reduce((total, record) => total + record.envelope.length, incoming) > MAX_ACCOUNT_BYTES) {
        return fail(413, 'backup_full', messages.error_backup_full())
      }
      const byteWait = await limiter.take(`backup|bytes|${clientIp(request)}`, RULES.backupAddressBytes, Date.now(), incoming)
      if (byteWait) return tooMany(byteWait)
      const versions = await accountStore.saveBackups(
        user.id,
        items.map((item) => ({ name: item.name, baseVersion: item.baseVersion, envelope: item.stored })),
        Date.now(),
      )
      if (!versions) {
        const now = await current(accountStore, user.id)
        return fail(409, 'conflict', messages.error_backup_conflict(), {
          current: items.map((item) => now.get(item.name) ?? nothing(item.name)),
        })
      }
      return json({ versions })
    }

    return fail(405, 'method_not_allowed', messages.error_method_not_allowed())
  } catch (error) {
    console.error('[backup]', request.method, error)
    return fail(500, 'server_error', messages.error_server())
  }
}
