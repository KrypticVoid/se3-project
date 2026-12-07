import type { Tone } from '~/lib/spending/plan-words'

/** Only what needs a look gets colour, and only in its words. */
export const PLAN_TONE_TEXT: Record<Tone, string> = { over: 'text-danger-text', warn: 'text-warning-text', quiet: 'text-foreground-muted' }

export const FIELD_LABEL = 'text-sm font-semibold text-ink'

/** Links in a detail's footer: quiet accent text, a full touch target on phones. */
export const FOOT_LINK = '-mx-2 inline-flex min-h-9 items-center gap-1 rounded-control px-2 text-sm font-medium text-accent-text hover:bg-accent-bg max-lg:min-h-11'
