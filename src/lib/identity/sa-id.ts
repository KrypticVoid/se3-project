import type { IsoDate } from '~/lib/dates'

// A South African ID number: YYMMDD SSSS C A Z (birth date, sequence, citizenship, a legacy digit, check digit).

export type SaIdProblem = 'length' | 'date' | 'citizenship' | 'checksum'

export type SaIdDetails = {
  dateOfBirth: IsoDate
  /** 0 a citizen, 1 a permanent resident, 2 a refugee. */
  citizenship: 'citizen' | 'resident' | 'refugee'
}

const CITIZENSHIP = { '0': 'citizen', '1': 'resident', '2': 'refugee' } as const

/** Spaces and dashes people type between groups don't count. */
export const digitsOnly = (raw: string) => raw.replace(/[\s-]/g, '')

/** The Luhn check, as Home Affairs uses for the last digit. */
export function passesLuhn(digits: string): boolean {
  let sum = 0
  for (let offset = 0; offset < digits.length; offset++) {
    let digit = Number(digits[digits.length - 1 - offset])
    if (offset % 2 === 1) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
  }
  return sum % 10 === 0
}

/** The birth date, with the century that puts it in the past. */
function birthDate(digits: string, today: IsoDate): IsoDate | null {
  const [yy, mm, dd] = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 6)]
  const thisYear = Number(today.slice(2, 4))
  const year = (Number(yy) > thisYear ? 1900 : 2000) + Number(yy)
  const iso = `${year}-${mm}-${dd}`
  const date = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso || iso > today) return null
  return iso
}

/** Checks a typed ID number; returns what it says about the person, or the first thing wrong with it. */
export function readSaId(raw: string, today: IsoDate): { ok: true; details: SaIdDetails } | { ok: false; problem: SaIdProblem } {
  const digits = digitsOnly(raw)
  if (!/^\d{13}$/.test(digits)) return { ok: false, problem: 'length' }
  const dateOfBirth = birthDate(digits, today)
  if (!dateOfBirth) return { ok: false, problem: 'date' }
  const citizenship = CITIZENSHIP[digits[10] as keyof typeof CITIZENSHIP]
  if (!citizenship) return { ok: false, problem: 'citizenship' }
  if (!passesLuhn(digits)) return { ok: false, problem: 'checksum' }
  return { ok: true, details: { dateOfBirth, citizenship } }
}

/** Whole years between a birth date and today. */
export function ageOn(dateOfBirth: IsoDate, today: IsoDate): number {
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4))
  return today.slice(5) < dateOfBirth.slice(5) ? years - 1 : years
}
