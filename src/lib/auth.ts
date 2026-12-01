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
  /**
   * How far the person got with setting up (src/lib/onboarding.ts): whether
   * they confirmed saving their recovery code, and whether they finished the
   * welcome. Account metadata only, never anything about their money. Missing
   * (an older server) means both done.
   */
  setup: z.object({ recoverySaved: z.boolean(), started: z.boolean() }).optional(),
})
export type User = z.infer<typeof userSchema>
export type SetupState = NonNullable<User['setup']>

/* ------------------------------------------------------------ form fields */

/**
 * Passwords people pick first, and the ones a breach list tries first. Short
 * on purpose: it catches the obvious ones without shipping a dictionary, and
 * the 8-character minimum already rules out the shorter favourites.
 */
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'password!', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'mypassword',
  '12345678', '123456789', '1234567890', '0123456789', '87654321', '987654321', '11111111', '00000000', '12341234',
  '11223344', '12121212', '123123123', '147258369', '123qwe123', '1234qwer', '1q2w3e4r', '1qaz2wsx', 'q1w2e3r4',
  '12qwaszx', 'zaq12wsx', 'qwertyui', 'qwertyuiop', 'qwerty12', 'qwerty123', 'asdfghjk', 'asdfghjkl', 'zxcvbnm1',
  'aa123456', 'abc12345', 'abcd1234', 'iloveyou', 'iloveyou1', 'loveyou1', 'sunshine', 'princess', 'football',
  'football1', 'baseball', 'superman', 'starwars', 'whatever', 'trustno1', 'letmein1', 'letmein123', 'welcome1',
  'welcome123', 'hello123', 'secret123', 'monkey123', 'dragon123', 'master12', 'shadow12', 'admin123', 'changeme',
  'computer', 'internet', 'test1234', 'testtest', 'default1', 'temp1234', 'guest123', 'money123', 'banking1',
  'springbok', 'springboks', 'southafrica', 'capetown', 'johannesburg', 'orora123', 'orora1234', 'ororabank',
  'orora2026', 'summer2026', 'winter2026', 'spring2026', 'autumn2026',
])

/** A blocklisted password, or one character over and over ("aaaaaaaa"). Case doesn't help. */
export const isCommonPassword = (password: string) => COMMON_PASSWORDS.has(password.toLowerCase()) || /^(.)\1+$/s.test(password)

/**
 * A new password, checked only here in the browser: the server never sees
 * passwords, just keys stretched from them (src/lib/crypto/keys.ts).
 */
export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Keep it under 128 characters')
  .refine((p) => p.trim().length > 0, 'A password can’t be only spaces')
  .refine((p) => !isCommonPassword(p), 'That one is easy to guess. Try a short phrase you’ll remember.')

const nameSchema = z.string().trim().min(2, 'Enter your full name').max(80, 'Keep it under 80 characters')

/** Typed in a form: spaces a phone keyboard adds are forgiven, and each problem gets its own words. */
const emailInput = z
  .string()
  .trim()
  .min(1, 'Enter your email address')
  .max(254, 'That email is too long')
  .pipe(z.email('Enter a valid email address, like name@example.com'))

/** "Type it again": a separate field, so a typo in a new password can't lock someone out of their data. */
const confirmField = z.string().min(1, 'Type your password again')
const MISMATCH = 'The passwords don’t match'

/** Checks `confirmPassword` against `field` once both have been typed, reported under the confirm field. */
function confirming<K extends string>(field: K) {
  return {
    path: ['confirmPassword'],
    message: MISMATCH,
    when: (payload: { value: unknown }) => {
      const v = payload.value as Record<string, unknown> | undefined
      return typeof v?.[field] === 'string' && typeof v.confirmPassword === 'string' && v.confirmPassword.length > 0
    },
  }
}

export const loginInputSchema = z.object({
  email: emailInput,
  password: z.string().min(1, 'Enter your password'),
})
export type LoginInput = z.infer<typeof loginInputSchema>

/** What register() needs: the form below without the retyped password. */
export const registerInputSchema = z.object({
  name: nameSchema,
  email: emailInput,
  password: passwordSchema,
})
export type RegisterInput = z.infer<typeof registerInputSchema>

/** The sign-up form: name, email, a password, and the same password again. */
export const registerFormSchema = registerInputSchema
  .extend({ confirmPassword: confirmField })
  .refine((v) => v.password === v.confirmPassword, confirming('password'))
  .refine((v) => typeof v.password !== 'string' || typeof v.email !== 'string' || v.password.trim().toLowerCase() !== v.email.toLowerCase(), {
    path: ['password'],
    message: 'Choose something other than your email address',
  })
export type RegisterForm = z.infer<typeof registerFormSchema>

/** PATCH /api/auth/me */
export const profileUpdateSchema = z.object({
  name: nameSchema,
  email: emailInput,
})
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>

/** POST /api/auth/password */
export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: passwordSchema,
})
export type PasswordChange = z.infer<typeof passwordChangeSchema>

/** Profile's change-password form: the new one typed twice. */
export const passwordChangeFormSchema = passwordChangeSchema
  .extend({ confirmPassword: confirmField })
  .refine((v) => v.newPassword === v.confirmPassword, confirming('newPassword'))

/** DELETE /api/auth/me: closing the account needs the password, like any destructive change. */
export const deleteAccountSchema = z.object({ password: z.string().min(1, 'Enter your password') })

/** Forgot-password form: the recovery code stands in for the password. */
export const recoverInputSchema = z.object({
  email: emailInput,
  code: z.string().trim().min(1, 'Enter your recovery code'),
  newPassword: passwordSchema,
})
export type RecoverInput = z.infer<typeof recoverInputSchema>

/** The forgot-password form, with the new password typed twice. */
export const recoverFormSchema = recoverInputSchema
  .extend({ confirmPassword: confirmField })
  .refine((v) => v.newPassword === v.confirmPassword, confirming('newPassword'))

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

const email = z.email('Enter a valid email address').max(254, 'That email is too long')

/** POST /api/auth/prelogin: the account's PBKDF2 settings (made-up ones for unknown emails). */
export const preloginRequestSchema = z.object({ email })
export const preloginResponseSchema = z.object({ kdf: kdfSchema })

export const registerRequestSchema = z.object({
  name: nameSchema,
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

/** POST /api/auth/recovery/rotate: replace the recovery code (needs the password). Answers with the user. */
export const recoveryRotateSchema = z.object({ authKey: keySchema, recoveryAuthKey: keySchema, recoveryKey: wrappedKeySchema })

/**
 * POST /api/auth/setup: one step of setting up, answered with the user.
 *  - 'recovery-saved': the person says they kept their recovery code. The key
 *    stretched from it proves it's the current one, not a code since replaced.
 *  - 'started': the welcome is done. Refused until the recovery code is saved.
 */
export const setupRequestSchema = z.discriminatedUnion('step', [
  z.object({ step: z.literal('recovery-saved'), recoveryAuthKey: keySchema }),
  z.object({ step: z.literal('started') }),
])
export type SetupRequest = z.infer<typeof setupRequestSchema>

/** A signed-in response: the user, and this session's device key (see src/lib/keyring.ts). */
export const sessionResponseSchema = z.object({ user: userSchema, deviceKey: keySchema })

/** Signing in also returns the data key, wrapped by the password. */
export const loginResponseSchema = sessionResponseSchema.extend({ passwordKey: wrappedKeySchema })

/** Body of a successful PATCH /api/auth/me. */
export const meResponseSchema = z.object({ user: userSchema })

export type FieldErrors = Partial<Record<string, string[]>>

/**
 * Why a session ended. The server says so on the session stream and on the
 * 401s that follow (src/server/session-events.server.ts), so a device that was
 * signed out from elsewhere can tell the person why, calmly.
 */
export const SIGN_OUT_REASONS = ['signed_out_elsewhere', 'password_changed', 'password_reset', 'account_closed', 'signed_out', 'expired'] as const
export const signOutReasonSchema = z.enum(SIGN_OUT_REASONS)
export type SignOutReason = z.infer<typeof signOutReasonSchema>

/** Every non-2xx auth response has this shape. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.array(z.string())).optional(),
    /** On a 401: why the session ended, when the server knows. A reason this build doesn't know is dropped. */
    reason: signOutReasonSchema.optional().catch(undefined),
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
