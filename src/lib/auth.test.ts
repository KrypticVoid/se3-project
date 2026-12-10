import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { z } from 'zod'
import {
  isCommonPassword,
  loginInputSchema,
  passwordChangeFormSchema,
  passwordSchema,
  recoverFormSchema,
  registerFormSchema,
  registerInputSchema,
  registerRequestSchema,
  setupRequestSchema,
  userSchema,
} from './auth'

/** The first message for each field, the way the forms show them. */
function errorsOf(schema: z.ZodType, values: unknown) {
  const result = schema.safeParse(values)
  if (result.success) return {}
  const fields = z.flattenError(result.error).fieldErrors as Record<string, string[]>
  return Object.fromEntries(Object.entries(fields).map(([field, errors]) => [field, errors[0]]))
}

const good = { name: 'Thandi Nkosi', email: 'thandi@example.test', password: 'quiet river morning', confirmPassword: 'quiet river morning' }

describe('passwords', () => {
  it('need 8 to 128 characters, not only spaces, and not a common one', () => {
    assert.equal(passwordSchema.safeParse('quiet river').success, true)
    assert.equal(passwordSchema.safeParse('short').error?.issues[0]?.message, 'Use at least 8 characters')
    assert.equal(passwordSchema.safeParse('x'.repeat(120) + 'abcdefghi').error?.issues[0]?.message, 'Keep it under 128 characters')
    assert.equal(passwordSchema.safeParse('        ').error?.issues[0]?.message, 'A password can’t be only spaces')
    for (const common of ['password', 'Password1', '12345678', 'qwertyui', 'orora123', 'ORORA123', 'aaaaaaaa']) {
      assert.match(passwordSchema.safeParse(common).error?.issues[0]?.message ?? '', /easy to guess/, common)
    }
    assert.equal(isCommonPassword('orora123'), true)
    assert.equal(isCommonPassword('orora river 123'), false)
  })
})

describe('the sign-up form', () => {
  it('accepts a good one, and hands register() only what it needs', () => {
    const parsed = registerFormSchema.parse({ ...good, name: '  Thandi Nkosi ', email: ' thandi@example.test ' })
    assert.equal(parsed.name, 'Thandi Nkosi', 'trimmed')
    assert.equal(parsed.email, 'thandi@example.test', 'a phone keyboard’s trailing space is forgiven')
    assert.deepEqual(Object.keys(registerInputSchema.parse(parsed)).sort(), ['email', 'name', 'password'], 'confirmPassword stays in the form')
  })

  it('says when the passwords don’t match, alongside every other problem', () => {
    const errors = errorsOf(registerFormSchema, { name: 'T', email: 'nope', password: 'quiet river morning', confirmPassword: 'quiet river mornin' })
    assert.deepEqual(errors, {
      name: 'Enter your full name',
      email: 'Enter a valid email address, like name@example.com',
      confirmPassword: 'The passwords don’t match',
    })
  })

  it('asks for the password again when it’s missing, and doesn’t call that a mismatch', () => {
    assert.deepEqual(errorsOf(registerFormSchema, { ...good, confirmPassword: '' }), { confirmPassword: 'Type your password again' })
  })

  it('copes with a form that sends nothing at all', () => {
    assert.deepEqual(Object.keys(errorsOf(registerFormSchema, {})).sort(), ['confirmPassword', 'email', 'name', 'password'])
  })

  it('gives friendly words for every limit', () => {
    assert.equal(errorsOf(registerFormSchema, { ...good, name: 'x'.repeat(81) }).name, 'Keep it under 80 characters')
    assert.equal(errorsOf(registerFormSchema, { ...good, email: '' }).email, 'Enter your email address')
    assert.equal(errorsOf(registerFormSchema, { ...good, email: `${'a'.repeat(250)}@example.test` }).email, 'That email is too long')
    assert.equal(errorsOf(registerFormSchema, { ...good, password: 'qwerty123', confirmPassword: 'qwerty123' }).password, 'That one is easy to guess. Try a short phrase you’ll remember.')
    assert.equal(
      errorsOf(registerFormSchema, { ...good, password: 'Thandi@Example.test', confirmPassword: 'Thandi@Example.test' }).password,
      'Choose something other than your email address',
    )
  })

  it('stays in step with what the server accepts', () => {
    const request = registerRequestSchema.shape
    assert.equal(request.name.safeParse('x'.repeat(80)).success, true)
    assert.equal(request.name.safeParse('x'.repeat(81)).success, false)
    assert.equal(request.email.safeParse(`${'a'.repeat(250)}@example.test`).success, false)
  })
})

describe('the other password forms', () => {
  it('reset: the new password twice, with the same rules', () => {
    const reset = { email: 'a@example.test', code: 'ABCD-EFGH', newPassword: 'a new long phrase', confirmPassword: 'a new long phrase' }
    assert.equal(recoverFormSchema.safeParse(reset).success, true)
    assert.deepEqual(errorsOf(recoverFormSchema, { ...reset, confirmPassword: 'a new long phrasE' }), { confirmPassword: 'The passwords don’t match' })
    assert.match(errorsOf(recoverFormSchema, { ...reset, newPassword: 'password', confirmPassword: 'password' }).newPassword ?? '', /easy to guess/)
  })

  it('change: the current one, then the new one twice', () => {
    const change = { currentPassword: 'old', newPassword: 'a new long phrase', confirmPassword: 'a new long phrase' }
    assert.equal(passwordChangeFormSchema.safeParse(change).success, true)
    assert.deepEqual(errorsOf(passwordChangeFormSchema, { ...change, confirmPassword: 'different phrase' }), {
      confirmPassword: 'The passwords don’t match',
    })
    assert.deepEqual(errorsOf(passwordChangeFormSchema, { ...change, currentPassword: '' }), { currentPassword: 'Enter your current password' })
  })

  it('sign-in: any password the account has (the rules only apply to new ones)', () => {
    assert.equal(loginInputSchema.safeParse({ email: 'a@example.test', password: 'x' }).success, true)
  })
})

describe('setup over the wire', () => {
  it('knows its two steps, and an older server’s user without setup', () => {
    assert.equal(setupRequestSchema.safeParse({ step: 'started' }).success, true)
    assert.equal(setupRequestSchema.safeParse({ step: 'recovery-saved' }).success, false, 'needs the key')
    assert.equal(setupRequestSchema.safeParse({ step: 'finished' }).success, false)
    const user = { id: 'usr_a', name: 'A', email: 'a@example.test', createdAt: new Date(0).toISOString() }
    assert.equal(userSchema.parse(user).setup, undefined)
    assert.deepEqual(userSchema.parse({ ...user, setup: { recoverySaved: false, started: false } }).setup, { recoverySaved: false, started: false })
  })
})
