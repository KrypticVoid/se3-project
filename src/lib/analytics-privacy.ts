/*
 * What may reach PostHog from this browser (src/lib/analytics.ts), as plain
 * functions and types so tests can pin it down: which features get used, never
 * what's in them. No amounts, balances, merchants, categories, counts, names,
 * emails or anything typed, and addresses lose everything after the path (the
 * transaction search lives in ?q=).
 */

/** Every event ORORA sends, and the only properties each may carry. */
export type AnalyticsEvents = {
  user_registered: undefined
  user_logged_in: undefined
  bank_connection_completed: undefined
  statement_imported: { format: string }
  transaction_added: { transaction_type: string; has_goal: boolean }
  transaction_recategorized: undefined
  transaction_deleted: undefined
  budget_saved: { operation: 'created' | 'updated'; period_type: 'monthly' | 'dates' }
  goal_saved: { operation: 'created' | 'updated'; goal_type: 'save' | 'debt'; has_due_date: boolean }
  data_exported: undefined
  ask_orora_opened: { from: 'nav' | 'insight' | 'read' }
  ask_orora_asked: undefined
  ai_read_answered: { choice: 'on' | 'off' }
  statement_ai_sorted: { automatic: boolean }
}

export type AnalyticsEvent = keyof AnalyticsEvents

/** "https://site/dashboard/transactions?q=pharmacy#top" → "https://site/dashboard/transactions" */
export function withoutQuery(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return ''
  }
}

type Bag = Record<string, unknown> | undefined

/** The parts of a captured event that carry properties (PostHog's CaptureResult). */
export type ScrubbableEvent = { properties?: Bag; $set?: Bag; $set_once?: Bag }

/**
 * PostHog's before_send: every address-like property (the page, the referrer,
 * the first page and referrer it remembers) loses its query and fragment.
 */
export function scrubEvent<T extends ScrubbableEvent>(event: T | null): T | null {
  if (!event) return event
  for (const bag of [event.properties, event.$set, event.$set_once]) {
    if (!bag) continue
    for (const [key, value] of Object.entries(bag)) {
      if (typeof value === 'string' && /^https?:\/\//i.test(value)) bag[key] = withoutQuery(value)
    }
  }
  return event
}
