import { useRef, useState, type FormEvent } from 'react'
import { FormAlert } from '~/components/ui/FormAlert'
import { useStepForm } from '~/hooks/useStepForm'
import { track } from '~/lib/analytics'
import { todayIso } from '~/lib/dates'
import { errorText } from '~/lib/error-text'
import { submitIdentity } from '~/lib/identity/client'
import { addressStepSchema, documentStepSchema, questionsStepSchema, toSubmission, type IdentityStatus } from '~/lib/identity/schema'
import * as messages from '~/paraglide/messages.js'
import { AddressStep, type AddressValues } from './AddressStep'
import { DocumentStep, type DocumentValues } from './DocumentStep'
import { IdentityChecking } from './IdentityChecking'
import { QuestionsStep, type QuestionsValues } from './QuestionsStep'

type Step = 'document' | 'address' | 'questions' | 'checking'

type Part = Exclude<Step, 'checking'>
const PARTS: Part[] = ['document', 'address', 'questions']
const TITLES: Record<Part, () => string> = {
  document: messages.identity_step_document,
  address: messages.identity_step_address,
  questions: messages.identity_step_questions,
}

/** The name on the account, split the usual way: the last word as the surname. */
function namesFrom(fullName: string) {
  const words = fullName.trim().split(/\s+/).filter(Boolean)
  return words.length > 1 ? { firstNames: words.slice(0, -1).join(' '), surname: words.at(-1) ?? '' } : { firstNames: words[0] ?? '', surname: '' }
}

/** The bank's identity check (FICA) in three short steps; the details go to the bank, not ORORA. */
export function IdentityCheck({
  fullName,
  onVerified,
  onCancel,
  cancelLabel = messages.identity_back(),
  continueLabel,
  intro = true,
}: {
  /** The account's name, to start the names from. */
  fullName: string
  onVerified: (identity: IdentityStatus) => void
  /** Back from the first step. */
  onCancel?: () => void
  cancelLabel?: string
  /** The button after the check passes ("Choose your bank"). */
  continueLabel: string
  /** Why the bank asks; off where the page already says it. */
  intro?: boolean
}) {
  const today = todayIso()
  const documentForm = useStepForm<DocumentValues, unknown>(documentStepSchema(today), {
    documentType: 'sa_id',
    ...namesFrom(fullName),
    idNumber: '',
    passportNumber: '',
    passportCountry: '',
    dateOfBirth: '',
    passportExpiry: '',
  })
  const addressForm = useStepForm<AddressValues, unknown>(addressStepSchema, { street: '', suburb: '', city: '', province: '', postalCode: '', mobile: '' })
  const questionsForm = useStepForm<QuestionsValues, unknown>(questionsStepSchema, {
    sourceOfFunds: '',
    taxElsewhere: '',
    taxCountry: '',
    taxNumber: '',
    publicRole: '',
    consent: false,
  })
  const [step, setStep] = useState<Step>('document')
  const [result, setResult] = useState<IdentityStatus | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  const go = (next: Step) => {
    setStep(next)
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: false }))
  }

  async function send() {
    const documentStep = documentStepSchema(today).safeParse(documentForm.values)
    const addressStep = addressStepSchema.safeParse(addressForm.values)
    const questionsStep = questionsStepSchema.safeParse(questionsForm.values)
    if (!documentStep.success || !addressStep.success || !questionsStep.success) return
    setFailure(null)
    setResult(null)
    go('checking')
    try {
      setResult(await submitIdentity(toSubmission(documentStep.data, addressStep.data, questionsStep.data)))
      track('identity_verified', { document: documentStep.data.documentType })
    } catch (error) {
      setFailure(errorText(error, messages.identity_error_failed()))
      go('questions')
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step === 'document' && documentForm.check()) go('address')
    else if (step === 'address' && addressForm.check()) go('questions')
    else if (step === 'questions' && questionsForm.check()) void send()
  }

  if (step === 'checking') {
    return (
      <IdentityChecking
        documentType={documentForm.values.documentType}
        result={result}
        continueLabel={continueLabel}
        onContinue={() => result && onVerified(result)}
      />
    )
  }

  const index = PARTS.indexOf(step)
  const back = () => (index === 0 ? onCancel?.() : go(PARTS[index - 1] ?? 'document'))
  return (
    <form
      noValidate
      onSubmit={onSubmit}
      onPointerDown={(event) => {
        if (event.target instanceof Element && event.target.closest('button')) for (const form of [documentForm, addressForm, questionsForm]) form.hold()
      }}
    >
      <div aria-hidden="true" className="grid grid-cols-3 gap-1.5">
        {PARTS.map((part, i) => (
          <span key={part} className={`h-1 rounded-full transition-colors ${i <= index ? 'bg-accent' : 'bg-border'}`} />
        ))}
      </div>
      <p className="mt-3 text-sm text-foreground-muted">{messages.identity_step_line({ step: index + 1, total: PARTS.length })}</p>
      <h2 ref={heading} tabIndex={-1} className="font-display text-xl text-ink outline-none">
        {TITLES[step]()}
      </h2>
      {intro && step === 'document' && <p className="mt-1 text-sm text-foreground-secondary">{messages.identity_intro()}</p>}
      <div className="mt-4">
        <FormAlert message={failure} />
        {step === 'document' && <DocumentStep form={documentForm} />}
        {step === 'address' && <AddressStep form={addressForm} />}
        {step === 'questions' && <QuestionsStep form={questionsForm} />}
      </div>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        {(index > 0 || onCancel) && (
          <button type="button" onClick={back} className="btn btn-ghost px-5 py-3">
            {index === 0 ? cancelLabel : messages.identity_back()}
          </button>
        )}
        <button type="submit" className="btn btn-primary px-6 py-3 sm:ml-auto">
          {step === 'questions' ? messages.identity_submit() : messages.identity_continue()}
        </button>
      </div>
    </form>
  )
}
