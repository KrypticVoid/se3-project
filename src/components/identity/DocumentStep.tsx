import { Field } from '~/components/ui/Field'
import { Icon } from '~/components/ui/Icon'
import { Segmented } from '~/components/ui/Segmented'
import { SelectField } from '~/components/ui/SelectField'
import { formatDayYear, todayIso } from '~/lib/dates'
import { COUNTRY_OPTIONS } from '~/lib/identity/countries'
import { readSaId, type SaIdDetails } from '~/lib/identity/sa-id'
import * as messages from '~/paraglide/messages.js'
import type { useStepForm } from '~/hooks/useStepForm'

export type DocumentValues = {
  documentType: 'sa_id' | 'passport'
  firstNames: string
  surname: string
  idNumber: string
  passportNumber: string
  passportCountry: string
  dateOfBirth: string
  passportExpiry: string
}

const CITIZENSHIP: Record<SaIdDetails['citizenship'], () => string> = {
  citizen: messages.identity_citizenship_citizen,
  resident: messages.identity_citizenship_resident,
  refugee: messages.identity_citizenship_refugee,
}

type Form = ReturnType<typeof useStepForm<DocumentValues, unknown>>

/** Step 1: which document, the names on it, and its number (an SA ID says the birth date itself). */
export function DocumentStep({ form }: { form: Form }) {
  const { values, set, field } = form
  const read = values.documentType === 'sa_id' ? readSaId(values.idNumber, todayIso()) : null
  const idField = field('idNumber')
  return (
    <div className="flex flex-col gap-4">
      <Segmented
        label={messages.identity_document_label()}
        value={values.documentType}
        onChange={(type) => set('documentType', type)}
        options={[
          { value: 'sa_id', label: messages.identity_document_sa_id() },
          { value: 'passport', label: messages.identity_document_passport() },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field {...field('firstNames')} label={messages.identity_first_names_label()} autoComplete="given-name" enterKeyHint="next" />
        <Field {...field('surname')} label={messages.identity_surname_label()} autoComplete="family-name" enterKeyHint="next" />
      </div>
      {values.documentType === 'sa_id' ? (
        <Field
          {...idField}
          label={messages.identity_id_number_label()}
          inputMode="numeric"
          autoComplete="off"
          maxLength={16}
          className="num"
          hint={
            read?.ok ? (
              <span className="inline-flex items-center gap-1.5 text-success-text">
                <Icon name="check" className="size-3.5" />
                {messages.identity_id_read({ date: formatDayYear(read.details.dateOfBirth), citizenship: CITIZENSHIP[read.details.citizenship]() })}
              </span>
            ) : (
              messages.identity_id_number_hint()
            )
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field {...field('passportNumber')} label={messages.identity_passport_number_label()} autoCapitalize="characters" autoComplete="off" spellCheck={false} />
            <SelectField
              id="passportCountry"
              className=""
              label={messages.identity_passport_country_label()}
              value={values.passportCountry}
              onChange={(code) => set('passportCountry', code)}
              options={[{ value: '', label: messages.identity_country_choose() }, ...COUNTRY_OPTIONS]}
              error={form.errors.passportCountry}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field {...field('dateOfBirth')} type="date" label={messages.identity_date_of_birth_label()} autoComplete="bday" max={todayIso()} />
            <Field {...field('passportExpiry')} type="date" label={messages.identity_passport_expiry_label()} autoComplete="off" min={todayIso()} />
          </div>
        </>
      )}
    </div>
  )
}
