import { useId } from 'react'
import { Field } from '~/components/ui/Field'
import { FieldError } from '~/components/ui/FieldError'
import { SelectField } from '~/components/ui/SelectField'
import { COUNTRY_OPTIONS } from '~/lib/identity/countries'
import { SOURCES_OF_FUNDS, type SourceOfFunds } from '~/lib/identity/schema'
import * as messages from '~/paraglide/messages.js'
import type { useStepForm } from '~/hooks/useStepForm'
import { YesNo } from './YesNo'

export type QuestionsValues = {
  sourceOfFunds: SourceOfFunds | ''
  taxElsewhere: 'yes' | 'no' | ''
  taxCountry: string
  taxNumber: string
  publicRole: 'yes' | 'no' | ''
  consent: boolean
}

const FUNDS: Record<SourceOfFunds, () => string> = {
  salary: messages.identity_funds_salary,
  business: messages.identity_funds_business,
  pension: messages.identity_funds_pension,
  family: messages.identity_funds_family,
  grant: messages.identity_funds_grant,
  bursary: messages.identity_funds_bursary,
  investments: messages.identity_funds_investments,
  other: messages.identity_funds_other,
}

type Form = ReturnType<typeof useStepForm<QuestionsValues, unknown>>

/** Step 3: the declarations every bank asks for, each one tap, and one agreement. */
export function QuestionsStep({ form }: { form: Form }) {
  const { values, set, field, errors } = form
  const consentId = useId()
  return (
    <div className="flex flex-col gap-5">
      <SelectField
        id="sourceOfFunds"
        className=""
        label={messages.identity_funds_label()}
        value={values.sourceOfFunds}
        onChange={(source) => set('sourceOfFunds', source)}
        options={[{ value: '' as const, label: messages.identity_funds_choose() }, ...SOURCES_OF_FUNDS.map((source) => ({ value: source, label: FUNDS[source]() }))]}
        error={errors.sourceOfFunds}
      />
      <div>
        <YesNo
          name="taxElsewhere"
          label={messages.identity_tax_label()}
          hint={messages.identity_tax_hint()}
          value={values.taxElsewhere}
          onChange={(answer) => set('taxElsewhere', answer)}
          error={errors.taxElsewhere}
        />
        {values.taxElsewhere === 'yes' && (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <SelectField
              id="taxCountry"
              className=""
              label={messages.identity_tax_country_label()}
              value={values.taxCountry}
              onChange={(code) => set('taxCountry', code)}
              options={[{ value: '', label: messages.identity_country_choose() }, ...COUNTRY_OPTIONS.filter((country) => country.value !== 'ZA')]}
              error={errors.taxCountry}
            />
            <Field {...field('taxNumber')} label={messages.identity_tax_number_label()} autoCapitalize="characters" autoComplete="off" spellCheck={false} />
          </div>
        )}
      </div>
      <YesNo
        name="publicRole"
        label={messages.identity_public_role_label()}
        hint={messages.identity_public_role_hint()}
        value={values.publicRole}
        onChange={(answer) => set('publicRole', answer)}
        error={errors.publicRole}
      />
      <div>
        <label htmlFor={consentId} className="flex cursor-pointer items-start gap-3 rounded-control border border-border-light bg-glass p-3.5 text-sm text-ink">
          <input
            id={consentId}
            name="consent"
            type="checkbox"
            checked={values.consent}
            onChange={(event) => set('consent', event.currentTarget.checked)}
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? `${consentId}-error` : undefined}
            className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]"
          />
          <span>{messages.identity_consent_label()}</span>
        </label>
        <FieldError id={`${consentId}-error`} message={errors.consent} />
      </div>
    </div>
  )
}
