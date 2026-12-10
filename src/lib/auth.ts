import { z } from 'zod'
import * as messages from '~/paraglide/messages.js'

// Used by both the forms and the server, so they never drift. Passwords never leave the browser.

export const userSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  createdAt: z.iso.datetime(),
  /** The shared demo account, which can't be changed or closed. */
  demo: z.boolean().optional(),
  /** Account metadata only, never anything about money. Missing (an older server) means both done. */
  setup: z.object({ recoverySaved: z.boolean(), started: z.boolean() }).optional(),
})
export type User = z.infer<typeof userSchema>
export type SetupState = NonNullable<User['setup']>

/* ------------------------------------------------------------ form fields */

// Short on purpose: catches the obvious ones without shipping a dictionary.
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

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

/** Checked only in the browser: the server only ever sees keys stretched from passwords. */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, { error: () => messages.auth_error_password_min({ min: PASSWORD_MIN }) })
  .max(PASSWORD_MAX, { error: () => messages.auth_error_password_max({ max: PASSWORD_MAX }) })
  .refine((password) => password.trim().length > 0, { error: () => messages.auth_error_password_spaces() })
  .refine((password) => !isCommonPassword(password), { error: () => messages.auth_error_password_common() })

const nameSchema = z
  .string()
  .trim()
  .min(2, { error: () => messages.auth_error_name_required() })
  .max(80, { error: () => messages.auth_error_name_max() })

/** Forgives the spaces a phone keyboard adds; each problem gets its own words. */
const emailInput = z
  .string()
  .trim()
  .min(1, { error: () => messages.auth_error_email_required() })
  .max(254, { error: () => messages.auth_error_email_long() })
  .pipe(z.email({ error: () => messages.auth_error_email_invalid() }))

/** Typed twice, as a typo in a new password could lock someone out of their data. */
const confirmField = z.string().min(1, { error: () => messages.auth_error_confirm_required() })

/** Compares once both are typed, and reports under the confirm field. */
function confirming<K extends string>(field: K) {
  return {
    path: ['confirmPassword'],
    error: () => messages.auth_error_password_mismatch(),
    when: (payload: { value: unknown }) => {
      const value = payload.value as Record<string, unknown> | undefined
      return typeof value?.[field] === 'string' && typeof value.confirmPassword === 'string' && value.confirmPassword.length > 0
    },
  }
}

export const loginInputSchema = z.object({
  email: emailInput,
  password: z.string().min(1, { error: () => messages.auth_error_password_required() }),
})
export type LoginInput = z.infer<typeof loginInputSchema>

export const registerInputSchema = z.object({
  name: nameSchema,
  email: emailInput,
  password: passwordSchema,
})
export type RegisterInput = z.infer<typeof registerInputSchema>

export const registerFormSchema = registerInputSchema
  .extend({ confirmPassword: confirmField })
  .refine((form) => form.password === form.confirmPassword, confirming('password'))
  .refine((form) => typeof form.password !== 'string' || typeof form.email !== 'string' || form.password.trim().toLowerCase() !== form.email.toLowerCase(), {
    path: ['password'],
    error: () => messages.auth_error_password_is_email(),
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
  currentPassword: z.string().min(1, { error: () => messages.auth_error_current_password_required() }),
  newPassword: passwordSchema,
})
export type PasswordChange = z.infer<typeof passwordChangeSchema>

export const passwordChangeFormSchema = passwordChangeSchema
  .extend({ confirmPassword: confirmField })
  .refine((form) => form.newPassword === form.confirmPassword, confirming('newPassword'))

/** DELETE /api/auth/me: closing the account needs the password, like any destructive change. */
export const deleteAccountSchema = z.object({ password: z.string().min(1, { error: () => messages.auth_error_password_required() }) })

/** Forgot-password form: the recovery code stands in for the password. */
export const recoverInputSchema = z.object({
  email: emailInput,
  code: z.string().trim().min(1, { error: () => messages.auth_error_recovery_code_required() }),
  newPassword: passwordSchema,
})
export type RecoverInput = z.infer<typeof recoverInputSchema>

export const recoverFormSchema = recoverInputSchema
  .extend({ confirmPassword: confirmField })
  .refine((form) => form.newPassword === form.confirmPassword, confirming('newPassword'))

/* ---------------------------------------------------- what goes over the wire */

/** 32 bytes, base64: an auth key or a device key. */
const keySchema = z.string().regex(/^[A-Za-z0-9+/]{43}=$/, 'Malformed key')

/** A 32-byte key wrapped with AES-256-GCM: 12-byte nonce, 48 bytes of ciphertext and tag. */
export const wrappedKeySchema = z.object({
  iv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
  ct: z.string().regex(/^[A-Za-z0-9+/]{64}$/),
})

/** New accounts must use at least the recommended rounds. */
export const kdfSchema = z.object({
  salt: z.string().regex(/^[A-Za-z0-9+/]{22}==$/),
  iterations: z.number().int().min(600_000).max(5_000_000),
})

const email = z.email({ error: () => messages.auth_error_email_invalid_short() }).max(254, { error: () => messages.auth_error_email_long() })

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

/** POST /api/auth/recovery/finish: a new password and recovery code; every device is signed out. */
export const recoveryFinishSchema = z.object({
  email,
  recoveryAuthKey: keySchema,
  kdf: kdfSchema,
  authKey: keySchema,
  passwordKey: wrappedKeySchema,
  newRecoveryAuthKey: keySchema,
  newRecoveryKey: wrappedKeySchema,
})

/** POST /api/auth/recovery/rotate: needs the password; answers with the user. */
export const recoveryRotateSchema = z.object({ authKey: keySchema, recoveryAuthKey: keySchema, recoveryKey: wrappedKeySchema })

/** POST /api/auth/setup. 'recovery-saved' proves the current code by its key; 'started' needs it. */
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

/** Signed out after this long without activity in any tab. */
export const IDLE_SIGN_OUT_MS = 15 * 60 * 1000
/** However active, a session ends this long after signing in. */
export const SESSION_MAX_MS = 12 * 60 * 60 * 1000

/** Sent on the session stream and later 401s, so a device signed out elsewhere can say why. */
export const SIGN_OUT_REASONS = ['signed_out_elsewhere', 'password_changed', 'password_reset', 'account_closed', 'signed_out', 'expired', 'inactive'] as const
export const signOutReasonSchema = z.enum(SIGN_OUT_REASONS)
export type SignOutReason = z.infer<typeof signOutReasonSchema>

/** Every non-2xx auth response has this shape. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.array(z.string())).optional(),
    /** On a 401: why the session ended, if known. A reason this build doesn't know is dropped. */
    reason: signOutReasonSchema.optional().catch(undefined),
  }),
})

/** Rejects absolute and protocol-relative URLs ("//evil.com", "/\evil.com"): no open redirects. */
export function safeRedirectPath(path: string | undefined, fallback = '/dashboard') {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) {
    return fallback
  }
  return path
}
