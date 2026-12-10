// What may reach PostHog: which features get used, never what's in them; addresses lose their query.
export type AnalyticsEvents = {
  user_registered: undefined
  user_logged_in: undefined
  /** The new account confirmed it kept its recovery code; never the code. */
  onboarding_recovery_saved: undefined
  /** How the person chose to start; never which bank or statement, or what came in. */
  onboarding_started: { choice: 'bank' | 'statement' | 'skip' }
  bank_connection_completed: undefined
  /** The bank confirmed who they are; never the document, its number or the answers. */
  identity_verified: { document: 'sa_id' | 'passport' }
  /** The choice made on sign-up, before an account exists to say more. */
  signup_bank_choice: { choice: 'now' | 'later' }
  statement_imported: { format: string }
  transaction_added: { transaction_type: string; has_goal: boolean }
  transaction_recategorized: undefined
  /** Where it came from; never which one, its merchant or its amount. */
  transaction_deleted: { source: 'manual' | 'statement' | 'bank' }
  budget_saved: { operation: 'created' | 'updated'; period_type: 'monthly' | 'dates' }
  goal_saved: { operation: 'created' | 'updated'; goal_type: 'save' | 'debt'; has_due_date: boolean }
  /** An existing transaction now counts towards a goal; only its source is sent. */
  goal_linked: { source: 'bank' | 'manual' | 'statement' }
  data_exported: undefined
  /** Only the kind of lines, never which lines or categories. */
  chart_lines_changed: { kind: 'totals' | 'balances' }
  ask_orora_opened: { from: 'nav' | 'widget' | 'insight' | 'read' }
  ask_orora_asked: undefined
  /** A change Ask ORORA proposed, by tool name only, and whether the customer said yes. */
  ask_orora_change: { tool: string; approved: boolean }
  ai_read_answered: { choice: 'on' | 'off'; from: 'overview' | 'profile' | 'ask' }
  statement_ai_sorted: { automatic: boolean }
  ai_mode_changed: { choice: 'on' | 'off'; from: 'profile' | 'ask' | 'menu' }
  /** Sorting new statement purchases with AI without asking each time. */
  ai_sort_answered: { choice: 'on' | 'off'; from: 'profile' | 'statement' | 'ask' }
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

/** The property-carrying parts of PostHog's CaptureResult. */
export type ScrubbableEvent = { properties?: Bag; $set?: Bag; $set_once?: Bag }

/** PostHog's before_send: strips the query and fragment from every address-like property. */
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
