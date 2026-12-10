import { z } from 'zod'
import { isoDateSchema, todayIso } from '~/lib/dates'
import { bankStatement } from './bank'
import { apiError, LATENCY_MS, requestUser } from './http'
import { delay, http, json } from './router'

const querySchema = z.object({ from: isoDateSchema, to: isoDateSchema })

export const transactionHandlers = [
  http.get('/api/transactions', async ({ request }) => {
    await delay(LATENCY_MS + 150)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')

    const url = new URL(request.url)
    const parsed = querySchema.safeParse({ from: url.searchParams.get('from'), to: url.searchParams.get('to') })
    if (!parsed.success || parsed.data.from > parsed.data.to) {
      return apiError(400, 'validation_error', 'Use ?from=YYYY-MM-DD&to=YYYY-MM-DD.')
    }
    return json(bankStatement(user, parsed.data.from, parsed.data.to, todayIso()))
  }),
]
