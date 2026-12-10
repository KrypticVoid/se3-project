import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { passwordSchema } from './auth'
import { passwordBits, passwordStrength } from './password-strength'

const THANDI = ['Thandi Nkosi', 'thandi.nkosi@example.test']

describe('password strength', () => {
  it('says nothing until something is typed, then counts down to 8 without rating it', () => {
    assert.deepEqual(passwordStrength(''), { level: 0, label: '', hint: '' })
    assert.deepEqual(passwordStrength('quiet'), { level: 0, label: 'Too short', hint: '3 more characters to go.' })
    assert.equal(passwordStrength('quiet r').hint, '1 more character to go.')
  })

  it('refuses exactly what the form refuses, in the form’s own words', () => {
    const samples = ['password', 'Password', '12345678', 'aaaaaaaa', '        ', 'x'.repeat(129), 'quiet river', 'Password1!', '84729163']
    for (const password of samples) {
      const refused = passwordSchema.safeParse(password).error?.issues[0]?.message
      const reading = passwordStrength(password)
      assert.equal(['Too common', 'Too long', 'Not allowed'].includes(reading.label), Boolean(refused), password)
      if (refused) assert.equal(reading.hint.replace(/\.$/, ''), refused.replace(/\.$/, ''), password)
    }
    assert.equal(passwordStrength('password').label, 'Too common')
    assert.equal(passwordStrength('x'.repeat(129)).label, 'Too long')
  })

  it('rates phrases of ordinary words strong, and short single words weak', () => {
    assert.equal(passwordStrength('quiet river morning').label, 'Strong')
    assert.equal(passwordStrength('jacaranda-sunrise-42').label, 'Strong')
    assert.equal(passwordStrength('purpleelephant').label, 'Good')
    assert.equal(passwordStrength('my dog max').label, 'Fair')
    assert.equal(passwordStrength('mydogmax').label, 'Weak')
    assert.equal(passwordStrength('mydogmax').hint, 'Add another word or two.')
  })

  it('sees through the usual dressing-up, and says which', () => {
    assert.deepEqual(passwordStrength('Password1!'), { level: 1, label: 'Weak', hint: 'Well-known words are tried first. Mix in words of your own.' })
    assert.equal(passwordStrength('Abcd1234!').hint, 'Runs like 1234 or qwerty are easy to guess.')
    assert.equal(passwordStrength('qwertyuiop12').hint, 'Runs like 1234 or qwerty are easy to guess.')
    assert.equal(passwordStrength('aaaabbbb').hint, 'Repeated letters or chunks add little. Try another word.')
    assert.equal(passwordStrength('Thandi2026', THANDI).hint, 'Leave out your name and email: they’re the first guesses.')
    assert.equal(passwordStrength('Thandi2026').hint, 'Years are easy to guess. Add a word instead.')
  })

  it('counts a capital only at the start as one bit, not a whole alphabet', () => {
    assert.ok(passwordBits('Mydogmax').bits - passwordBits('mydogmax').bits === 1)
    assert.ok(passwordBits('MyDogMax').bits > passwordBits('Mydogmax').bits + 5)
  })

  it('doesn’t mistake everyday words or double letters for runs or repeats', () => {
    for (const phrase of ['first street power', 'party in the tower', 'define upon response', 'coffee balloon committee']) {
      assert.deepEqual(passwordBits(phrase).patterns, [], phrase)
    }
  })

  it('refuses the person’s own email, and stops nagging about patterns once strong', () => {
    assert.deepEqual(passwordStrength(' Thandi.Nkosi@example.test', THANDI), {
      level: 1,
      label: 'Not allowed',
      hint: 'Choose something other than your email address.',
    })
    const strong = passwordStrength('thandi walks the long dune road', THANDI)
    assert.equal(strong.label, 'Strong')
    assert.equal(strong.hint, 'Make sure you’ll remember it: it unlocks your encrypted data.')
  })
})
