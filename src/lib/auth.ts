import { z } from 'zod'

// Shared auth contract: the client validates forms with these schemas, and the
// server (src/server/auth-api.server.ts) validates requests with the same ones,
// so the two never drift. Passwords and recovery codes never leave the browser:
// the server gets keys derived from them (src/lib/crypto/keys.ts).

export const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  createdAt: z.iso.datetime(),
  /** The shared demo account, which can't be changed or closed. */
  demo: z.boolean().optional(),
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

/** Forgot-password form: the recovery code stands in for the password. */
export const recoverInputSchema = z.object({
  email: z.email('Enter a valid email address'),
  code: z.string().trim().min(1, 'Enter your recovery code'),
  newPassword: z.string().min(8, 'Use at least 8 characters'),
})
export type RecoverInput = z.infer<typeof recoverInputSchema>

/* ---------------------------------------------------- what goes over the wire */

/** 32 bytes, base64: an auth key or a device key. */
const keySchema = z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'Malformed key')

/** A 32-byte key wrapped with AES-256-GCM: 12-byte nonce, 48 bytes of ciphertext and tag. */
export const wrappedKeySchema = z.object({
  iv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
  ct: z.string().regex(/^[A-Za-z0-9+/]{64}$/),
})

/** PBKDF2 settings for an account. New ones must use at least the recommended rounds. */
export const kdfSchema = z.object({
  salt: z.string().regex(/^[A-Za-z0-9+/]{22}==$/),
  iterations: z.number().int().min(600_000).max(5_000_000),
})

const email = z.email().max(254)

/** POST /api/auth/prelogin: the account's PBKDF2 settings (made-up ones for unknown emails). */
export const preloginRequestSchema = z.object({ email })
export const preloginResponseSchema = z.object({ kdf: kdfSchema })

export const registerRequestSchema = z.object({
  name: registerInputSchema.shape.name.max(80, 'Keep it under 80 characters'),
  email,
  kdf: kdfSchema,
  authKey: keySchema,
  passwordKey: wrappedKeySchema,
  recoveryAuthKey: keySchema,
  recoveryKey: wrappedKeySchema,
})

export const loginRequestSchema = z.object({ email, authKey: keySchema })

/** POST /api/auth/password. Other devices are signed out. */
export const passwordRequestSchema = z.object({
  currentAuthKey: keySchema,
  kdf: kdfSchema,
  authKey: keySchema,
  passwordKey: wrappedKeySchema,
})

/** DELETE /api/auth/me */
export const deleteRequestSchema = z.object({ authKey: keySchema })

/** POST /api/auth/recovery/start: proves the code, and gets the data key wrapped by it. */
export const recoveryStartSchema = z.object({ email, recoveryAuthKey: keySchema })
export const recoveryStartResponseSchema = z.object({ recoveryKey: wrappedKeySchema })

/** POST /api/auth/recovery/finish: a new password and a new recovery code; every device is signed out. */
export const recoveryFinishSchema = z.object({
  email,
  recoveryAuthKey: keySchema,
  kdf: kdfSchema,
  authKey: keySchema,
  passwordKey: wrappedKeySchema,
  newRecoveryAuthKey: keySchema,
  newRecoveryKey: wrappedKeySchema,
})

/** POST /api/auth/recovery/rotate: replace the recovery code (needs the password). */
export const recoveryRotateSchema = z.object({ authKey: keySchema, recoveryAuthKey: keySchema, recoveryKey: wrappedKeySchema })

/** A signed-in response: the user, and this session's device key (see src/lib/keyring.ts). */
export const sessionResponseSchema = z.object({ user: userSchema, deviceKey: keySchema })

/** Signing in also returns the data key, wrapped by the password. */
export const loginResponseSchema = sessionResponseSchema.extend({ passwordKey: wrappedKeySchema })

/** Body of a successful PATCH /api/auth/me. */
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
