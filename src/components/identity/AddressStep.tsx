import { Field } from '~/components/ui/Field'
import { SelectField } from '~/components/ui/SelectField'
import { PROVINCES, type Province } from '~/lib/identity/schema'
import * as messages from '~/paraglide/messages.js'
import type { useStepForm } from '~/hooks/useStepForm'

export type AddressValues = {
  street: string
  suburb: string
  city: string
  province: Province | ''
  postalCode: string
  mobile: string
}

const PROVINCE_NAMES: Record<Province, () => string> = {
  EC: messages.identity_province_ec,
  FS: messages.identity_province_fs,
  GP: messages.identity_province_gp,
  KZN: messages.identity_province_kzn,
  LP: messages.identity_province_lp,
  MP: messages.identity_province_mp,
  NC: messages.identity_province_nc,
  NW: messages.identity_province_nw,
  WC: messages.identity_province_wc,
}

type Form = ReturnType<typeof useStepForm<AddressValues, unknown>>

/** Step 2: the home address banks must hold (FICA), and a mobile number to reach them on. */
export function AddressStep({ form }: { form: Form }) {
  const { values, set, field } = form
  return (
    <div className="flex flex-col gap-4">
      <Field {...field('street')} label={messages.identity_street_label()} hint={messages.identity_street_hint()} autoComplete="address-line1" enterKeyHint="next" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field {...field('suburb')} label={messages.identity_suburb_label()} autoComplete="address-level3" enterKeyHint="next" />
        <Field {...field('city')} label={messages.identity_city_label()} autoComplete="address-level2" enterKeyHint="next" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-4">
        <SelectField
          id="province"
          className=""
          label={messages.identity_province_label()}
          value={values.province}
          onChange={(province) => set('province', province)}
          options={[{ value: '' as const, label: messages.identity_province_choose() }, ...PROVINCES.map((code) => ({ value: code, label: PROVINCE_NAMES[code]() }))]}
          error={form.errors.province}
        />
        <Field {...field('postalCode')} label={messages.identity_postal_code_label()} inputMode="numeric" autoComplete="postal-code" maxLength={4} className="num" />
      </div>
      <Field {...field('mobile')} type="tel" label={messages.identity_mobile_label()} hint={messages.identity_mobile_hint()} autoComplete="tel" inputMode="tel" />
    </div>
  )
}
