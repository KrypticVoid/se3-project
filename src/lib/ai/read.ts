import { z } from 'zod'
import { SPENDING_CATEGORIES, type SpendingCategory } from '~/lib/spending/categories'
import type { Dashboard, Insight } from '~/lib/spending/insights'
import { budgetsAndGoals, recurringPayments, spendingSummary } from './answers'

/*
 * ORORA's read: a short written take on the period the overview shows, by
 * Claude, worked out from the same small summaries Ask ORORA's tools hand it
 * (./answers.ts). The browser builds the request, because only it holds the
 * data; /api/ai/read passes it to the model and returns a tidied answer; the
 * overview shows it in place of the app's own notes. Only for customers who
 * turned it on (src/lib/preferences.ts), and only behind the ask-orora flag.
 */

export const AI_READ_LIMITS = {
  /** The three summaries for even a busy year are a few KB. */
  maxRequestBytes: 48_000,
  notes: 4,
  questions: 3,
}

const summary = z.record(z.string(), z.unknown())

/** POST /api/ai/read: the period's summaries, as the browser worked them out. */
export const readRequestSchema = z.object({ spending: summary, plans: summary, recurring: summary })
export type ReadRequest = z.infer<typeof readRequestSchema>

export function readRequest(d: Dashboard): ReadRequest {
  return { spending: spendingSummary(d), plans: budgetsAndGoals(d), recurring: recurringPayments(d) }
}

const NOTE_CATEGORIES = [...SPENDING_CATEGORIES, 'none'] as const

/**
 * What the model is asked to write. Lengths are guidance in the descriptions,
 * not hard limits, so a slightly long sentence never fails the whole read;
 * tidyRead() trims what comes back.
 */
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
    .filter((n) => n.title.trim() && n.body.trim())
    .slice(0, AI_READ_LIMITS.notes)
    .map(
      (n, i): AiNote => ({
        id: `ai-${i}`,
        tone: n.tone,
        title: keepAmountsWhole(clip(n.title, 80)),
        body: keepAmountsWhole(clip(n.body, 220)),
        ...(n.category !== 'none' ? { category: n.category as SpendingCategory } : {}),
        followUp: clip(n.followUp || `Tell me more about this: ${n.title}`, 100),
      }),
    )
  const questions = raw.questions
    .map((q) => clip(q, 90))
    .filter((q) => q.length > 3)
    .slice(0, AI_READ_LIMITS.questions)
  return { headline: keepAmountsWhole(clip(raw.headline, 260)), notes, questions }
}
