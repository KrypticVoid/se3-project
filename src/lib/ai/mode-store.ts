import { forgetReads, stopAi } from './client'
import { AI_DEFAULTS, changeAi, parseAiChoices, sameAi, type AiChoices } from './mode'

// One key per account, so one account's yes never answers for another signed in on this browser.
const KEY_PREFIX = 'orora.ai.'
/** Where the choices lived before AI mode: device-wide, in the preferences. */
const LEGACY_KEY = 'orora.prefs'

const cache = new Map<string, AiChoices>()
const listeners = new Set<() => void>()

const keyFor = (userId: string) => `${KEY_PREFIX}${userId}`

/** Moves the old device-wide aiRead/aiSort to this account once, so no other account inherits them. */
function migrate(userId: string): AiChoices {
  let legacy: Record<string, unknown> = {}
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? '{}')
    if (raw && typeof raw === 'object') legacy = raw as Record<string, unknown>
  } catch {
    // Unreadable: nothing to carry over.
  }
  const choices = parseAiChoices(undefined, legacy)
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(choices))
    if ('aiRead' in legacy || 'aiSort' in legacy) {
      const rest = { ...legacy }
      delete rest.aiRead
      delete rest.aiSort
      localStorage.setItem(LEGACY_KEY, JSON.stringify(rest))
    }
  } catch {
    // Blocked storage: the choices last for this visit.
  }
  return choices
}

function load(userId: string): AiChoices {
  const hit = cache.get(userId)
  if (hit) return hit
  let choices: AiChoices = AI_DEFAULTS
  try {
    const raw = localStorage.getItem(keyFor(userId))
    choices = raw === null ? migrate(userId) : parseAiChoices(JSON.parse(raw))
  } catch {
    // Blocked or garbled storage: the defaults, which send nothing without a yes.
  }
  cache.set(userId, choices)
  return choices
}

/** Whatever the source (here, another tab, the backup), turning AI off stops what's in flight. */
function applyChoices(userId: string, next: AiChoices) {
  const before = cache.get(userId)
  cache.set(userId, next)
  if (before?.on && !next.on) stopAi()
  else if (before?.read === true && next.read !== true) forgetReads()
  listeners.forEach((listener) => listener())
}

function save(userId: string, next: AiChoices) {
  applyChoices(userId, next)
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(next))
  } catch {
    // Blocked storage: the choices last for this visit.
  }
}

/** Another tab changed them (or cleared the site's storage). */
function onStorage(event: StorageEvent) {
  if (event.storageArea !== localStorage) return
  if (event.key === null) {
    for (const userId of [...cache.keys()]) applyChoices(userId, AI_DEFAULTS)
    return
  }
  if (!event.key.startsWith(KEY_PREFIX)) return
  const userId = event.key.slice(KEY_PREFIX.length)
  if (!cache.has(userId)) return
  let next: AiChoices = AI_DEFAULTS
  try {
    if (event.newValue !== null) next = parseAiChoices(JSON.parse(event.newValue))
  } catch {
    // Garbled: the defaults.
  }
  applyChoices(userId, next)
}

export function subscribeToAiChoices(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}

export const getAiChoices = (userId: string): AiChoices => load(userId)

/** Stamped with the time, so it wins over older copies elsewhere. */
export function setAiChoices(userId: string, change: Partial<Omit<AiChoices, 'changedAt'>>) {
  save(userId, changeAi(load(userId), change, Date.now()))
}

/** Take a copy from elsewhere (the backup) as it is, when it differs. */
export function replaceAiChoices(userId: string, next: AiChoices) {
  if (!sameAi(load(userId), next)) save(userId, next)
}
