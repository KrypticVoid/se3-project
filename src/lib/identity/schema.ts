import { z } from 'zod'
import type { IsoDate } from '~/lib/dates'
import * as messages from '~/paraglide/messages.js'
import { COUNTRY_CODES } from './countries'
import { ageOn, digitsOnly, readSaId, type SaIdProblem } from './sa-id'

// What a bank asks under FICA before it shares account data: who you are, where you live, and a few declarations.

export const PROVINCES = ['EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC'] as const
export type Province = (typeof PROVINCES)[number]

export const SOURCES_OF_FUNDS = ['salary', 'business', 'pension', 'family', 'grant', 'bursary', 'investments', 'other'] as const
export type SourceOfFunds = (typeof SOURCES_OF_FUNDS)[number]

export const ADULT_AGE = 18

const ID_PROBLEM: Record<SaIdProblem, () => string> = {
  length: messages.identity_error_id_length,
  date: messages.identity_error_id_date,
  citizenship: messages.identity_error_id_citizenship,
  checksum: messages.identity_error_id_checksum,
}

const personName = (required: () => string) =>
  z
    .string()
    .trim()
    .min(1, { error: required })
    .max(60, { error: () => messages.identity_error_name_long() })
    .regex(/^\p{L}[\p{L}\p{M}' .-]*$/u, { error: () => messages.identity_error_name_letters() })

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: () => messages.identity_error_date() })

/** Step 1, the identity document. `today` keeps the age and expiry checks testable. */
export function documentStepSchema(today: IsoDate) {
  const names = {
    firstNames: personName(() => messages.identity_error_first_names_required()),
    surname: personName(() => messages.identity_error_surname_required()),
  }
  return z.discriminatedUnion('documentType', [
    z.object({
      documentType: z.literal('sa_id'),
      ...names,
      idNumber: z.string().superRefine((value, context) => {
        const read = readSaId(value, today)
        if (!read.ok) return void context.addIssue({ code: 'custom', message: ID_PROBLEM[read.problem]() })
        if (ageOn(read.details.dateOfBirth, today) < ADULT_AGE) context.addIssue({ code: 'custom', message: messages.identity_error_under_age() })
      }),
    }),
    z.object({
      documentType: z.literal('passport'),
      ...names,
      passportNumber: z
        .string()
        .transform((value) => digitsOnly(value).toUpperCase())
        .pipe(z.string().regex(/^[A-Z0-9]{6,9}$/, { error: () => messages.identity_error_passport_number() })),
      passportCountry: z.string().refine((code) => COUNTRY_CODES.has(code), { error: () => messages.identity_error_country() }),
      dateOfBirth: isoDate.refine((date) => date <= today && ageOn(date, today) >= ADULT_AGE, { error: () => messages.identity_error_under_age() }),
      passportExpiry: isoDate.refine((date) => date > today, { error: () => messages.identity_error_passport_expired() }),
    }),
  ])
}

/** Spaces, dashes and brackets don't count; +27 and a leading 0 mean the same. */
export const normaliseMobile = (raw: string) => raw.replace(/[\s()-]/g, '').replace(/^0/, '+27')

/** Step 2, where they live and how the bank can reach them. */
export const addressStepSchema = z.object({
  street: z
    .string()
    .trim()
    .min(3, { error: () => messages.identity_error_street() })
    .max(100, { error: () => messages.identity_error_too_long() }),
  suburb: z
    .string()
    .trim()
    .min(2, { error: () => messages.identity_error_suburb() })
    .max(60, { error: () => messages.identity_error_too_long() }),
  city: z
    .string()
    .trim()
    .min(2, { error: () => messages.identity_error_city() })
    .max(60, { error: () => messages.identity_error_too_long() }),
  province: z.enum(PROVINCES, { error: () => messages.identity_error_province() }),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, { error: () => messages.identity_error_postal_code() }),
  mobile: z
    .string()
    .transform(normaliseMobile)
    .pipe(z.string().regex(/^\+27[6-8]\d{8}$/, { error: () => messages.identity_error_mobile() })),
})

/** Step 3: where the money comes from, tax elsewhere, a public role, and agreement to pass it all on. */
export const questionsStepSchema = z
  .object({
    sourceOfFunds: z.enum(SOURCES_OF_FUNDS, { error: () => messages.identity_error_source_of_funds() }),
    taxElsewhere: z.enum(['yes', 'no'], { error: () => messages.identity_error_choose() }),
    taxCountry: z.string().optional(),
    taxNumber: z.string().optional(),
    publicRole: z.enum(['yes', 'no'], { error: () => messages.identity_error_choose() }),
    consent: z.literal(true, { error: () => messages.identity_error_consent() }),
  })
  .superRefine((answers, context) => {
    if (answers.taxElsewhere !== 'yes') return
    if (!answers.taxCountry || !COUNTRY_CODES.has(answers.taxCountry) || answers.taxCountry === 'ZA')
      context.addIssue({ code: 'custom', path: ['taxCountry'], message: messages.identity_error_tax_country() })
    if (!/^[A-Z0-9-]{4,20}$/.test((answers.taxNumber ?? '').trim().toUpperCase()))
      context.addIssue({ code: 'custom', path: ['taxNumber'], message: messages.identity_error_tax_number() })
  })

export type DocumentStep = z.infer<ReturnType<typeof documentStepSchema>>
export type AddressStep = z.infer<typeof addressStepSchema>
export type QuestionsStep = z.infer<typeof questionsStepSchema>

/** What goes to the bank: typed, normalised, and nothing ORORA keeps. */
export const identitySubmissionSchema = z.object({
  names: z.object({ first: z.string().min(1).max(60), surname: z.string().min(1).max(60) }),
  document: z.discriminatedUnion('type', [
    z.object({ type: z.literal('sa_id'), number: z.string().regex(/^\d{13}$/) }),
    z.object({
      type: z.literal('passport'),
      number: z.string().regex(/^[A-Z0-9]{6,9}$/),
      country: z.string().length(2),
      dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      expires: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
  ]),
  address: z.object({
    street: z.string().min(3).max(100),
    suburb: z.string().min(2).max(60),
    city: z.string().min(2).max(60),
    province: z.enum(PROVINCES),
    postalCode: z.string().regex(/^\d{4}$/),
  }),
  mobile: z.string().regex(/^\+27[6-8]\d{8}$/),
  sourceOfFunds: z.enum(SOURCES_OF_FUNDS),
  taxResidencies: z.array(z.object({ country: z.string().length(2), number: z.string().regex(/^[A-Z0-9-]{4,20}$/) })).max(3),
  publicRole: z.boolean(),
  consentedAt: z.string(),
})
export type IdentitySubmission = z.infer<typeof identitySubmissionSchema>

export function toSubmission(document: DocumentStep, address: AddressStep, answers: QuestionsStep, now = new Date()): IdentitySubmission {
  return {
    names: { first: document.firstNames, surname: document.surname },
    document:
      document.documentType === 'sa_id'
        ? { type: 'sa_id', number: digitsOnly(document.idNumber) }
        : {
            type: 'passport',
            number: document.passportNumber,
            country: document.passportCountry,
            dateOfBirth: document.dateOfBirth,
            expires: document.passportExpiry,
          },
    address: { street: address.street, suburb: address.suburb, city: address.city, province: address.province, postalCode: address.postalCode },
    mobile: address.mobile,
    sourceOfFunds: answers.sourceOfFunds,
    taxResidencies:
      answers.taxElsewhere === 'yes' && answers.taxCountry ? [{ country: answers.taxCountry, number: (answers.taxNumber ?? '').trim().toUpperCase() }] : [],
    publicRole: answers.publicRole === 'yes',
    consentedAt: now.toISOString(),
  }
}

/** The bank's answer: whether they're verified, and the little it shows back (never the full number). */
export const identityStatusSchema = z.object({
  status: z.enum(['none', 'verified']),
  reference: z.string().optional(),
  document: z.enum(['sa_id', 'passport']).optional(),
  /** The document number's last three characters. */
  lastDigits: z.string().max(3).optional(),
  verifiedAt: z.string().optional(),
  /** A public role means the bank looks a little closer; it doesn't stop the link. */
  extraReview: z.boolean().optional(),
})
export type IdentityStatus = z.infer<typeof identityStatusSchema>
