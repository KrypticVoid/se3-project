import * as messages from '~/paraglide/messages.js'
import { isCommonPassword, PASSWORD_MAX, PASSWORD_MIN, passwordSchema } from './auth'

export type StrengthLevel = 0 | 1 | 2 | 3 | 4

/** Level 0 is not rated yet (nothing typed, or too short); 1 is anything else the form refuses, or a weak password it would take. */
export type PasswordStrength = { level: StrengthLevel; label: string; hint: string }

type Pattern = 'personal' | 'common' | 'sequence' | 'repeat' | 'year'

// Words tried early wherever they sit in a password; whole common passwords are refused outright (auth.ts).
const COMMON_WORDS = [
  'password', 'passw0rd', 'p@ssw0rd', 'letmein', 'welcome', 'iloveyou', 'admin', 'login', 'monkey', 'dragon',
  'sunshine', 'princess', 'football', 'baseball', 'soccer', 'rugby', 'cricket', 'superman', 'batman', 'starwars',
  'master', 'shadow', 'secret', 'summer', 'winter', 'spring', 'autumn', 'springbok', 'southafrica', 'capetown',
  'johannesburg', 'durban', 'pretoria', 'orora', 'bank', 'money', 'hello', 'love',
]
const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', '!@#$%^&*()'].flatMap((row) => [row, [...row].reverse().join('')])

// Bits needed for each level; a phrase of three or four ordinary words reaches Strong.
const FAIR_BITS = 40
const GOOD_BITS = 55
const STRONG_BITS = 70

// Most useful advice first: the first pattern found gives the hint.
const PATTERN_HINTS: Record<Pattern, () => string> = {
  personal: messages.auth_strength_hint_personal,
  common: messages.auth_strength_hint_common,
  sequence: messages.auth_strength_hint_sequence,
  repeat: messages.auth_strength_hint_repeat,
  year: messages.auth_strength_hint_year,
}
const PATTERN_ORDER: Pattern[] = ['personal', 'common', 'sequence', 'repeat', 'year']

const LEVELS: Record<Exclude<StrengthLevel, 0>, { label: () => string; hint: () => string }> = {
  1: { label: messages.auth_strength_weak, hint: messages.auth_strength_weak_hint },
  2: { label: messages.auth_strength_fair, hint: messages.auth_strength_fair_hint },
  3: { label: messages.auth_strength_good, hint: messages.auth_strength_good_hint },
  4: { label: messages.auth_strength_strong, hint: messages.auth_strength_strong_hint },
}

/** Words of three letters or more from a name or email ("thandi.nkosi@…" gives thandi, nkosi, thandinkosi). */
function personalWords(personal: string[]) {
  const words = personal.flatMap((text) => {
    const lower = text.toLowerCase().trim()
    const part = lower.includes('@') ? lower.slice(0, lower.indexOf('@')) : lower
    return [...part.split(/[^\p{L}\p{N}]+/u), part.replace(/[^\p{L}\p{N}]+/gu, '')]
  })
  return [...new Set(words)].filter((word) => word.length >= 3)
}

const longestStart = (rest: string, words: string[]) => words.reduce((best, word) => (word.length > best && rest.startsWith(word) ? word.length : best), 0)

/** How far a run goes from here: 4+ letters (abcd, qwer), or 3+ other characters (123, !@#). Shorter letter runs sit inside everyday words (first, street, power). */
function sequenceLength(rest: string) {
  let run = 1
  const step = rest.charCodeAt(1) - rest.charCodeAt(0)
  const sameKind = (a: string, b: string) => (/\d/.test(a) && /\d/.test(b)) || (/[a-z]/.test(a) && /[a-z]/.test(b))
  if (Math.abs(step) === 1) {
    while (run < rest.length && rest.charCodeAt(run) - rest.charCodeAt(run - 1) === step && sameKind(rest.charAt(run - 1), rest.charAt(run))) run++
  }
  for (const row of KEYBOARD_ROWS) {
    let length = Math.min(rest.length, row.length)
    while (length > run && !row.includes(rest.slice(0, length))) length--
    if (row.includes(rest.slice(0, length))) run = Math.max(run, length)
  }
  return run >= (/[a-z]/.test(rest.slice(0, run)) ? 4 : 3) ? run : 0
}

/** A guessable piece starting at `i`, worth one character however long it is. */
function patternAt(lower: string, i: number, personal: string[]): { pattern: Pattern; length: number } | null {
  const rest = lower.slice(i)
  const own = longestStart(rest, personal)
  if (own) return { pattern: 'personal', length: own }
  const word = longestStart(rest, COMMON_WORDS)
  if (word) return { pattern: 'common', length: word }
  if (/^(19|20)\d\d/.test(rest)) return { pattern: 'year', length: 4 }
  const run = sequenceLength(rest)
  if (run) return { pattern: 'sequence', length: run }
  // A third of the same character ("aaa"; a double letter is ordinary), or the chunk just before it again ("hellohello", "1212").
  if (i > 0 && lower[i] === lower[i - 1] && lower[i + 1] === lower[i]) {
    let length = 2
    while (lower[i + length] === lower[i]) length++
    return { pattern: 'repeat', length }
  }
  for (let span = Math.min(i, rest.length, 16); span >= 2; span--) {
    const chunk = rest.slice(0, span)
    if ((span >= 3 || !/[a-z]/.test(chunk)) && lower.slice(i - span, i) === chunk) return { pattern: 'repeat', length: span }
  }
  return null
}

/** How many symbols each character is drawn from; a capital only at the start counts as a bit, not 26 letters. */
function alphabet(password: string) {
  let size = 0
  let bonus = 0
  if (/[a-z]/.test(password)) size += 26
  if (/^[A-Z][^A-Z]*$/.test(password)) bonus += 1
  else if (/[A-Z]/.test(password)) size += 26
  if (/\d/.test(password)) size += 10
  if (/[!-/:-@[-`{-~]/.test(password)) size += 33
  if (/\s/.test(password)) size += 1
  if (/[^\p{ASCII}]/u.test(password)) size += 100
  return { size: Math.max(size, 10), bonus }
}

/** A rough count of the guesses a password would take, in bits, and the patterns that cut it down. */
export function passwordBits(password: string, personal: string[] = []) {
  const lower = password.toLowerCase()
  const own = personalWords(personal)
  const found = new Set<Pattern>()
  let length = 0
  for (let i = 0; i < lower.length; length++) {
    const match = patternAt(lower, i, own)
    if (match) found.add(match.pattern)
    i += match?.length ?? 1
  }
  const { size, bonus } = alphabet(password)
  return { bits: length * Math.log2(size) + bonus, patterns: PATTERN_ORDER.filter((pattern) => found.has(pattern)) }
}

/** The meter's reading. `personal`: the person's name and email, which make poor passwords. */
export function passwordStrength(password: string, personal: string[] = []): PasswordStrength {
  if (!password) return { level: 0, label: '', hint: '' }
  const left = PASSWORD_MIN - password.length
  if (left > 0) return { level: 0, label: messages.auth_strength_too_short(), hint: messages.auth_strength_too_short_hint({ count: left }) }
  // The form's own rule decides what's refused, so the meter never passes what submitting won't.
  const refused = passwordSchema.safeParse(password).error?.issues[0]?.message
  if (refused) {
    const label =
      password.length > PASSWORD_MAX
        ? messages.auth_strength_too_long()
        : password.trim() && isCommonPassword(password)
          ? messages.auth_strength_too_common()
          : messages.auth_strength_not_allowed()
    return { level: 1, label, hint: /[.!?]$/.test(refused) ? refused : `${refused}.` }
  }
  const email = personal.find((text) => text.includes('@'))?.trim().toLowerCase()
  if (email && password.trim().toLowerCase() === email) {
    return { level: 1, label: messages.auth_strength_not_allowed(), hint: messages.auth_error_password_is_email_hint() }
  }

  const { bits, patterns } = passwordBits(password, personal)
  const level: StrengthLevel = bits >= STRONG_BITS ? 4 : bits >= GOOD_BITS ? 3 : bits >= FAIR_BITS ? 2 : 1
  const pattern = level < 4 ? patterns[0] : undefined
  return { level, label: LEVELS[level].label(), hint: pattern ? PATTERN_HINTS[pattern]() : LEVELS[level].hint() }
}
