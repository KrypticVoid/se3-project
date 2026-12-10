import { ApiError, apiRequest } from '~/lib/api'
import { registerSignOutCleanup } from '~/lib/session-reset'
import type { MerchantHint } from '~/lib/spending/classify'
import type { Dashboard } from '~/lib/spending/insights'
import { aiReadSchema, readRequest, type AiRead } from './read'
import { sortItems, sortResponseSchema, type SortResult, type SortRow } from './sorting'

// Requests carry summaries only the browser could work out; answers live in memory only.

/** FNV-1a, so the same data isn't read twice. */
function fingerprint(text: string) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

/** By account, period and data: gone on reload or sign-out. */
const reads = new Map<string, Promise<AiRead>>()
const finished = new Map<string, AiRead>()
const latestByPeriod = new Map<string, AiRead>()
/** Bumped whenever the reads are forgotten, so an answer that arrives afterwards isn't kept. */
let era = 0

/** Every read and sort listens to this, so turning AI off stops them all at once. */
let controller = new AbortController()

/** A request stopped by stopAi() fails quietly, as 'aborted', however the fetch layer reported it. */
function stoppable<T>(signal: AbortSignal, request: Promise<T>): Promise<T> {
  return request.catch((error: unknown) => {
    if (signal.aborted) throw new ApiError('Stopped.', 'aborted')
    throw error
  })
}

export type PreparedRead = { key: string; body: string; userId: string; period: string }

/** The key changes only when the summaries do. */
export function prepareRead(userId: string, dashboard: Dashboard): PreparedRead {
  const body = JSON.stringify(readRequest(dashboard))
  return { body, key: `${userId}|${dashboard.period}|${fingerprint(body)}`, userId, period: dashboard.period }
}

/** Already arrived, so the overview can show it at once. */
export function readyRead(prepared: PreparedRead): AiRead | null {
  return finished.get(prepared.key) ?? null
}

export function loadRead(prepared: PreparedRead): Promise<AiRead> {
  let pending = reads.get(prepared.key)
  if (!pending) {
    const { signal } = controller
    const asked = era
    pending = stoppable(signal, apiRequest('/api/ai/read', { method: 'POST', body: prepared.body, signal })).then((response) => {
      const { read } = aiReadSchema.parse(response)
      if (era === asked) {
        finished.set(prepared.key, read)
        latestByPeriod.set(`${prepared.userId}|${prepared.period}`, read)
      }
      return read
    })
    const mine = pending
    // Only this request's own entry: a newer one for the same data may have taken its place.
    pending.catch(() => {
      if (reads.get(prepared.key) === mine) reads.delete(prepared.key)
    })
    reads.set(prepared.key, pending)
  }
  return pending
}

/** For Ask ORORA's suggested questions. */
export const lastRead = (userId: string, period: string) => latestByPeriod.get(`${userId}|${period}`) ?? null

export function forgetReads() {
  era += 1
  reads.clear()
  finished.clear()
  latestByPeriod.clear()
}

/** In-flight work fails quietly as 'aborted'; later requests get a fresh signal. */
export function stopAi() {
  controller.abort()
  controller = new AbortController()
  forgetReads()
}
// None outlive the session, not even a request still on its way.
registerSignOutCleanup(() => stopAi())

export type RowCategory = SortResult & { key: number }

/** One question per distinct merchant; the answer applies to every row with that merchant. */
export async function sortWithAi(rows: SortRow[], known: MerchantHint[]): Promise<RowCategory[]> {
  if (!rows.length) return []
  const { request, rowsFor } = sortItems(rows, known)
  const { signal } = controller
  const body = await stoppable(signal, apiRequest('/api/ai/classify', { method: 'POST', body: JSON.stringify(request), signal }))
  const { results } = sortResponseSchema.parse(body)
  return results.flatMap((result) => (rowsFor.get(result.id) ?? []).map((key) => ({ ...result, key })))
}
