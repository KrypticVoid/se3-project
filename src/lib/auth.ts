import { z } from 'zod'

// Shared auth contract: the client validates forms with these schemas and the
// mock API (src/mocks) validates requests with the same ones, so the two never drift.

export const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  createdAt: z.iso.datetime(),
})
export type User = z.infer<typeof userSchema>

export const loginInputSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
})
export type LoginInput = z.infer<typeof loginInputSchema>

export const registerInputSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name'),
  email: z.email('Enter a valid email address'),
  password: z.string().min(8, 'Use at least 8 characters'),
})
export type RegisterInput = z.infer<typeof registerInputSchema>

/** PATCH /api/auth/me */
export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80, 'Keep it under 80 characters'),
  email: z.email('Enter a valid email address'),
})
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>

/** POST /api/auth/password */
export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(8, 'Use at least 8 characters'),
})
export type PasswordChange = z.infer<typeof passwordChangeSchema>

/** DELETE /api/auth/me: closing the account needs the password, like any destructive change. */
export const deleteAccountSchema = z.object({ password: z.string().min(1, 'Enter your password') })

/** Body of a successful POST /api/auth/login or /api/auth/register. */
export const authResponseSchema = z.object({ token: z.string(), user: userSchema })

/** Body of a successful GET /api/auth/me. */
export const meResponseSchema = z.object({ user: userSchema })

export type FieldErrors = Partial<Record<string, string[]>>

/** Every non-2xx auth response has this shape. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.array(z.string())).optional(),
  }),
})

/**
 * Only follow same-origin paths after sign-in: rejects absolute URLs and
 * protocol-relative ones ("//evil.com", "/\evil.com") to avoid open redirects.
 */
export function safeRedirectPath(path: string | undefined, fallback = '/dashboard') {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) {
    return fallback
  }
  return path
}
