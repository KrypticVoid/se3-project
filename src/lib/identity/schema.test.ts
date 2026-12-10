import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { passesLuhn } from './sa-id'
import { addressStepSchema, documentStepSchema, identitySubmissionSchema, normaliseMobile, questionsStepSchema, toSubmission } from './schema'

const TODAY = '2026-12-10'

/** Twelve digits plus the Luhn check digit that makes them valid. */
function withCheckDigit(first12: string) {
  for (let digit = 0; digit <= 9; digit++) if (passesLuhn(first12 + digit)) return first12 + digit
  throw new Error('unreachable')
}

describe('documentStepSchema', () => {
  const schema = documentStepSchema(TODAY)
  const names = { firstNames: 'Thandi Grace', surname: 'Nkosi' }

  it('takes a valid SA ID with names', () => {
    assert.equal(schema.safeParse({ documentType: 'sa_id', ...names, idNumber: '8001015009087' }).success, true)
  })

  it('turns away someone under 18', () => {
    const minor = withCheckDigit('100101500908')
    const result = schema.safeParse({ documentType: 'sa_id', ...names, idNumber: minor })
    assert.equal(result.success, false)
  })

  it('keeps names to letters, spaces, hyphens and apostrophes', () => {
    assert.equal(schema.safeParse({ documentType: 'sa_id', firstNames: "Zoë-Anne O'Neil", surname: 'van der Merwe', idNumber: '8001015009087' }).success, true)
    assert.equal(schema.safeParse({ documentType: 'sa_id', firstNames: 'R2D2', surname: 'Nkosi', idNumber: '8001015009087' }).success, false)
  })

  it('takes a passport that is valid and in date', () => {
    const passport = { documentType: 'passport', ...names, passportNumber: 'a12 345 678', passportCountry: 'ZW', dateOfBirth: '1990-04-02', passportExpiry: '2030-01-01' }
    const result = schema.safeParse(passport)
    assert.equal(result.success, true)
    assert.equal(result.success && result.data.documentType === 'passport' && result.data.passportNumber, 'A12345678')
  })

  it('turns away an expired passport, an unknown country and a bad number', () => {
    const passport = { documentType: 'passport', ...names, passportNumber: 'A1234567', passportCountry: 'ZW', dateOfBirth: '1990-04-02', passportExpiry: '2030-01-01' }
    assert.equal(schema.safeParse({ ...passport, passportExpiry: TODAY }).success, false)
    assert.equal(schema.safeParse({ ...passport, passportCountry: 'XX' }).success, false)
    assert.equal(schema.safeParse({ ...passport, passportNumber: 'A12' }).success, false)
    assert.equal(schema.safeParse({ ...passport, passportNumber: 'A1234567890' }).success, false)
  })
})

describe('addressStepSchema', () => {
  const address = { street: '12 Long Street', suburb: 'Gardens', city: 'Cape Town', province: 'WC', postalCode: '8001', mobile: '082 123 4567' }

  it('takes a full address and normalises the mobile number', () => {
    const result = addressStepSchema.safeParse(address)
    assert.equal(result.success && result.data.mobile, '+27821234567')
  })

  it('needs a four-digit postal code, a province and a South African mobile', () => {
    assert.equal(addressStepSchema.safeParse({ ...address, postalCode: '801' }).success, false)
    assert.equal(addressStepSchema.safeParse({ ...address, province: '' }).success, false)
    assert.equal(addressStepSchema.safeParse({ ...address, mobile: '021 123 4567' }).success, false)
    assert.equal(addressStepSchema.safeParse({ ...address, mobile: '+44 7700 900123' }).success, false)
  })
})

describe('normaliseMobile', () => {
  it('reads 0, +27, spaces and brackets the same', () => {
    for (const typed of ['0821234567', '082 123 4567', '+27 82 123 4567', '(082) 123-4567']) assert.equal(normaliseMobile(typed), '+27821234567')
  })
})

describe('questionsStepSchema', () => {
  const answers = { sourceOfFunds: 'salary', taxElsewhere: 'no', taxCountry: '', taxNumber: '', publicRole: 'no', consent: true }

  it('takes every question answered and consent given', () => {
    assert.equal(questionsStepSchema.safeParse(answers).success, true)
  })

  it('needs consent and an answer to each question', () => {
    assert.equal(questionsStepSchema.safeParse({ ...answers, consent: false }).success, false)
    assert.equal(questionsStepSchema.safeParse({ ...answers, publicRole: '' }).success, false)
    assert.equal(questionsStepSchema.safeParse({ ...answers, sourceOfFunds: '' }).success, false)
  })

  it('asks for the country and tax number only when they pay tax elsewhere', () => {
    const elsewhere = { ...answers, taxElsewhere: 'yes' }
    const result = questionsStepSchema.safeParse(elsewhere)
    assert.equal(result.success, false)
    assert.deepEqual(result.error?.issues.map((issue) => issue.path.join('.')).sort(), ['taxCountry', 'taxNumber'])
    assert.equal(questionsStepSchema.safeParse({ ...elsewhere, taxCountry: 'ZA', taxNumber: '123456789' }).success, false)
    assert.equal(questionsStepSchema.safeParse({ ...elsewhere, taxCountry: 'GB', taxNumber: 'ab123456c' }).success, true)
  })
})

describe('toSubmission', () => {
  it('builds what the bank accepts, with tax residency only when there is one', () => {
    const document = documentStepSchema(TODAY).parse({ documentType: 'sa_id', firstNames: 'Thandi', surname: 'Nkosi', idNumber: '800101 5009 087' })
    const address = addressStepSchema.parse({ street: '12 Long Street', suburb: 'Gardens', city: 'Cape Town', province: 'WC', postalCode: '8001', mobile: '0821234567' })
    const answers = questionsStepSchema.parse({ sourceOfFunds: 'salary', taxElsewhere: 'yes', taxCountry: 'GB', taxNumber: 'ab123456c', publicRole: 'no', consent: true })
    const submission = toSubmission(document, address, answers, new Date('2026-12-10T08:00:00Z'))
    assert.deepEqual(submission.document, { type: 'sa_id', number: '8001015009087' })
    assert.deepEqual(submission.taxResidencies, [{ country: 'GB', number: 'AB123456C' }])
    assert.equal(submission.publicRole, false)
    assert.equal(identitySubmissionSchema.safeParse(submission).success, true)
  })
})
