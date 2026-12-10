import { z } from 'zod'
import { SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard, Insight } from '~/lib/spending/insights'
import { budgetsAndGoals, recurringPayments, spendingSummary } from './answers'

export const AI_READ_LIMITS = {
  /** The three summaries for even a busy year are a few KB. */
  maxRequestBytes: 48_000,
  notes: 4,
  questions: 3,
}

const summary = z.record(z.string(), z.unknown())

/** POST /api/ai/read. The browser builds it, since only it holds the data. */
export const readRequestSchema = z.object({ spending: summary, plans: summary, recurring: summary })
export type ReadRequest = z.infer<typeof readRequestSchema>

export function readRequest(dashboard: Dashboard): ReadRequest {
  return { spending: spendingSummary(dashboard), plans: budgetsAndGoals(dashboard), recurring: recurringPayments(dashboard) }
}

const NOTE_CATEGORIES = [...SPENDING_CATEGORIES, 'none'] as const

// Lengths are guidance, not limits, so a long sentence never fails the read; tidyRead trims them.
export const readOutputSchema = z.object({
  headline: z
    .string()
    .describe('One or two plain sentences, at most 200 characters: the story of this period, what matters most and why.'),
  notes: z
    .array(
      z.object({
        tone: z.enum(['warning', 'positive', 'neutral']),
        title: z.string().describe('At most 60 characters.'),
        body: z.string().describe('One sentence, at most 160 characters.'),
        category: z.enum(NOTE_CATEGORIES).describe('The spending category the note is about, or "none".'),
        followUp: z.string().describe('The question the customer would ask next about this note, in their words, at most 70 characters.'),
      }),
    )
    .describe('Two to four notes, the most useful first.'),
  questions: z.array(z.string()).describe('Three short questions, at most 60 characters each, they might ask about this period.'),
})
export type ReadOutput = z.infer<typeof readOutputSchema>

export type AiNote = Insight & { followUp: string }
export type AiRead = { headline: string; notes: AiNote[]; questions: string[] }

/** The read as the browser receives it. */
export const aiReadSchema = z.object({
  read: z.object({
    headline: z.string().max(400),
    notes: z
      .array(
        z.object({
          id: z.string(),
          tone: z.enum(['warning', 'positive', 'neutral']),
          title: z.string().max(200),
          body: z.string().max(400),
          category: z.enum(SPENDING_CATEGORIES).optional(),
          followUp: z.string().max(200),
        }),
      )
      .max(AI_READ_LIMITS.notes),
    questions: z.array(z.string().max(200)).max(AI_READ_LIMITS.questions),
  }),
})

/** Cut at a word near the limit, with an ellipsis, rather than mid-word. */
export function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, '')}…`
}

/** Keep an amount on one line: "R 14 262" never breaks after the R or between its digit groups. */
export function keepAmountsWhole(text: string): string {
  return text.replace(/\bR\s+(?=\d)/g, 'R\u00a0').replace(/(\d)[ \u202f](?=\d{3}(?!\d))/g, '$1\u00a0')
}

/** Trim the model's answer to what the overview has room for, and drop anything empty. */
export function tidyRead(raw: ReadOutput): AiRead {
  const notes = raw.notes
    .filter((note) => note.title.trim() && note.body.trim())
    .slice(0, AI_READ_LIMITS.notes)
    .map(
      (note, i): AiNote => ({
        id: `ai-${i}`,
        tone: note.tone,
        title: keepAmountsWhole(clip(note.title, 80)),
        body: keepAmountsWhole(clip(note.body, 220)),
        ...(note.category !== 'none' ? { category: note.category as SpendingCategory } : {}),
        followUp: clip(note.followUp || `Tell me more about this: ${note.title}`, 100),
      }),
    )
  const questions = raw.questions
    .map((question) => clip(question, 90))
    .filter((question) => question.length > 3)
    .slice(0, AI_READ_LIMITS.questions)
  return { headline: keepAmountsWhole(clip(raw.headline, 260)), notes, questions }
}
