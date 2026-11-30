import { apiRequest } from '~/lib/api'
import type { MerchantHint } from '~/lib/spending/classify'
import type { Dashboard } from '~/lib/spending/insights'
import { aiReadSchema, readRequest, type AiRead } from './read'
import { sortItems, sortResponseSchema, type SortResult, type SortRow } from './sorting'

// The browser's side of ORORA's read and statement sorting (the server's is
// src/server/ai-tasks.server.ts). Both send summaries the browser worked out
// from data only it can open; the answers aren't stored anywhere.

/** A small, stable fingerprint of a request, so the same data isn't read twice. */
function fingerprint(text: string) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

/** Reads made in this page's memory, by account, period and data: gone on reload or sign-out. */
const reads = new Map<string, Promise<AiRead>>()
const finished = new Map<string, AiRead>()
const latestByPeriod = new Map<string, AiRead>()

export type PreparedRead = { key: string; body: string; userId: string; period: string }

/** The request for a dashboard's read, and the key it's kept under (it changes only when the summaries do). */
export function prepareRead(userId: string, d: Dashboard): PreparedRead {
  const body = JSON.stringify(readRequest(d))
  return { body, key: `${userId}|${d.period}|${fingerprint(body)}`, userId, period: d.period }
}

/** The read for this data if it has already arrived, so the overview can show it at once. */
export function readyRead(prepared: PreparedRead): AiRead | null {
  return finished.get(prepared.key) ?? null
}

/** ORORA's read of the period the dashboard shows: from memory when the data hasn't changed. */
export function loadRead(prepared: PreparedRead): Promise<AiRead> {
  let pending = reads.get(prepared.key)
  if (!pending) {
    pending = apiRequest('/api/ai/read', { method: 'POST', body: prepared.body }).then((response) => {
      const { read } = aiReadSchema.parse(response)
      finished.set(prepared.key, read)
      latestByPeriod.set(`${prepared.userId}|${prepared.period}`, read)
      return read
    })
    pending.catch(() => reads.delete(prepared.key))
    reads.set(prepared.key, pending)
  }
  return pending
}

/** The last read finished for a period, if any (Ask ORORA suggests its questions). */
export const lastRead = (userId: string, period: string) => latestByPeriod.get(`${userId}|${period}`) ?? null

/** Forget every read, e.g. when the customer turns the feature off. */
export function forgetReads() {
  reads.clear()
  finished.clear()
  latestByPeriod.clear()
}

export type RowCategory = SortResult & { key: number }

/**
 * Categories for a statement's purchases, from the model: one question per
 * distinct merchant, the answer applied to every row with that merchant.
 */
export async function sortWithAi(rows: SortRow[], known: MerchantHint[]): Promise<RowCategory[]> {
  if (!rows.length) return []
  const { request, rowsFor } = sortItems(rows, known)
  const body = await apiRequest('/api/ai/classify', { method: 'POST', body: JSON.stringify(request) })
  const { results } = sortResponseSchema.parse(body)
  return results.flatMap((result) => (rowsFor.get(result.id) ?? []).map((key) => ({ ...result, key })))
}
