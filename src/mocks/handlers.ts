import { delay, http, HttpResponse } from 'msw'
import { z } from 'zod'
import {
  deleteAccountSchema,
  loginInputSchema,
  passwordChangeSchema,
  profileUpdateSchema,
  registerInputSchema,
} from '~/lib/auth'
import { bankHandlers } from './bank'
import { bankingHandlers } from './banking'
import { mockDb, toPublicUser } from './db'
import { apiError, bearerToken, LATENCY_MS, readJson, requestUser } from './utils'

export const authHandlers = [
  http.post('/api/auth/login', async ({ request }) => {
    await delay(LATENCY_MS)
    const parsed = loginInputSchema.safeParse(await readJson(request))
    if (!parsed.success) {
      return apiError(400, 'validation_error', 'Check the highlighted fields.', z.flattenError(parsed.error).fieldErrors)
    }

    const user = mockDb.findUserByEmail(parsed.data.email)
    if (!user || user.password !== parsed.data.password) {
      return apiError(401, 'invalid_credentials', 'That email and password don’t match our records.')
    }

    const token = mockDb.createSession(user.id)
    return HttpResponse.json({ token, user: toPublicUser(user) })
  }),

  http.post('/api/auth/register', async ({ request }) => {
    await delay(LATENCY_MS)
    const parsed = registerInputSchema.safeParse(await readJson(request))
    if (!parsed.success) {
      return apiError(400, 'validation_error', 'Check the highlighted fields.', z.flattenError(parsed.error).fieldErrors)
    }

    if (mockDb.findUserByEmail(parsed.data.email)) {
      return apiError(409, 'email_taken', 'An account with this email already exists.', {
        email: ['An account with this email already exists'],
      })
    }

    const user = mockDb.createUser(parsed.data)
    const token = mockDb.createSession(user.id)
    return HttpResponse.json({ token, user: toPublicUser(user) }, { status: 201 })
  }),

  http.get('/api/auth/me', async ({ request }) => {
    await delay(LATENCY_MS / 2)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    return HttpResponse.json({ user: toPublicUser(user) })
  }),

  http.patch('/api/auth/me', async ({ request }) => {
    await delay(LATENCY_MS)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    const parsed = profileUpdateSchema.safeParse(await readJson(request))
    if (!parsed.success) {
      return apiError(400, 'validation_error', 'Check the highlighted fields.', z.flattenError(parsed.error).fieldErrors)
    }
    const owner = mockDb.findUserByEmail(parsed.data.email)
    if (owner && owner.id !== user.id) {
      return apiError(409, 'email_taken', 'Another account already uses this email.', {
        email: ['Another account already uses this email'],
      })
    }
    const updated = mockDb.updateUser(user.id, parsed.data)
    return updated ? HttpResponse.json({ user: toPublicUser(updated) }) : apiError(404, 'not_found', 'Account not found.')
  }),

  http.post('/api/auth/password', async ({ request }) => {
    await delay(LATENCY_MS)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    const parsed = passwordChangeSchema.safeParse(await readJson(request))
    if (!parsed.success) {
      return apiError(400, 'validation_error', 'Check the highlighted fields.', z.flattenError(parsed.error).fieldErrors)
    }
    if (parsed.data.currentPassword !== user.password) {
      return apiError(400, 'wrong_password', 'That isn’t your current password.', {
        currentPassword: ['That isn’t your current password'],
      })
    }
    mockDb.updateUser(user.id, { password: parsed.data.newPassword })
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('/api/auth/sessions', async ({ request }) => {
    await delay(LATENCY_MS / 2)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    return HttpResponse.json({ count: mockDb.countSessions(user.id) })
  }),

  http.post('/api/auth/sessions/revoke-others', async ({ request }) => {
    await delay(LATENCY_MS)
    const user = requestUser(request)
    const token = bearerToken(request)
    if (!user || !token) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    return HttpResponse.json({ ended: mockDb.deleteOtherSessions(user.id, token) })
  }),

  http.delete('/api/auth/me', async ({ request }) => {
    await delay(LATENCY_MS)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    const parsed = deleteAccountSchema.safeParse(await readJson(request))
    if (!parsed.success || parsed.data.password !== user.password) {
      return apiError(400, 'wrong_password', 'That password isn’t right.', { password: ['That password isn’t right'] })
    }
    mockDb.deleteUser(user.id)
    return new HttpResponse(null, { status: 204 })
  }),

  http.post('/api/auth/logout', async ({ request }) => {
    await delay(LATENCY_MS / 2)
    const token = bearerToken(request)
    if (token) mockDb.deleteSession(token)
    return new HttpResponse(null, { status: 204 })
  }),
]

export const handlers = [...authHandlers, ...bankHandlers, ...bankingHandlers]
