import { useEffect, useRef, useState, type FocusEvent, type FormEvent } from 'react'
import { z } from 'zod'
import type { FieldErrors } from '~/lib/auth'
import { ApiError } from '~/lib/api'

type Options = {
  /**
   * Fields to check again when another one changes, once they've been filled
   * in: `{ password: ['confirmPassword'] }`, so fixing the first password
   * tells the person at once whether the retyped one still matches.
   */
  linked?: Record<string, string[]>
}

type Values = Record<string, FormDataEntryValue>

const valuesOf = (form: HTMLFormElement): Values => Object.fromEntries(new FormData(form))

/**
 * Form state for the account forms (sign-in, sign-up, reset, profile).
 *
 * Errors come at a calm pace: a field is checked when the person leaves it
 * having typed something (tabbing past an empty one says nothing yet), and,
 * once it shows an error, again as they type, so the message goes the moment
 * it's fixed. Submitting checks everything and moves focus to the first field
 * that needs attention. The server's field errors go under their inputs while
 * the value they were about is still there; anything the form can't point at
 * becomes one form-level message. A second submit while one is under way is
 * ignored.
 *
 * Spread `formProps` on the <form>. Wrap the inputs in
 * `<fieldset disabled={pending}>` so nothing changes mid-request.
 */
export function useAuthForm<T>(schema: z.ZodType<T>, submit: (values: T) => Promise<unknown>, { linked = {} }: Options = {}) {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  /** The last failure's code ('email_taken', 'network_error'…), for a form that offers a way forward. */
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const formRef = useRef<HTMLFormElement | null>(null)
  const inFlight = useRef(false)
  /** Fields the person has left with something in them: checked on every change from then on. */
  const touched = useRef(new Set<string>())
  /** The server's word on a field, and the value it was about. It stands until that value changes. */
  const serverErrors = useRef(new Map<string, { value: FormDataEntryValue | undefined; messages: string[] }>())
  /** A field to focus once the errors have rendered (and the fieldset is enabled again). */
  const [focusRequest, setFocusRequest] = useState<{ name: string } | null>(null)

  useEffect(() => {
    if (!focusRequest) return
    const control = formRef.current?.elements.namedItem(focusRequest.name)
    if (control instanceof HTMLElement) control.focus()
  }, [focusRequest])

  /** Every problem with the form as it is now: the schema's, then the server's that still apply. */
  function problems(form: HTMLFormElement): FieldErrors {
    const values = valuesOf(form)
    const parsed = schema.safeParse(values)
    const errors: FieldErrors = parsed.success ? {} : { ...(z.flattenError(parsed.error).fieldErrors as FieldErrors) }
    for (const [name, server] of serverErrors.current) {
      if (values[name] === server.value) errors[name] ??= server.messages
      else serverErrors.current.delete(name)
    }
    return errors
  }

  /** Re-check `names`, leaving every other field's message as it is. `keep` decides which are due. */
  function recheck(form: HTMLFormElement, names: string[], due: (name: string, current: FieldErrors) => boolean) {
    const now = problems(form)
    setFieldErrors((current) => {
      let next = current
      for (const name of names) {
        if (!due(name, current)) continue
        const messages = now[name]
        if (messages?.[0] === current[name]?.[0]) continue
        next = next === current ? { ...current } : next
        if (messages?.length) next[name] = messages
        else delete next[name]
      }
      return next
    })
  }

  const nameOf = (target: EventTarget) =>
    (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && target.name && target.type !== 'hidden' ? target : null

  function onBlur(event: FocusEvent<HTMLFormElement>) {
    const field = nameOf(event.target)
    if (!field || inFlight.current) return
    // Leaving an empty field the person hasn't filled in yet: nothing to say until they submit.
    if (!field.value && !touched.current.has(field.name)) return
    touched.current.add(field.name)
    const others = (linked[field.name] ?? []).filter((n) => touched.current.has(n))
    recheck(event.currentTarget, [field.name, ...others], () => true)
  }

  function onInput(event: FormEvent<HTMLFormElement>) {
    const field = nameOf(event.target)
    if (!field) return
    const others = linked[field.name] ?? []
    recheck(event.currentTarget, [field.name, ...others], (name, current) =>
      // This field only while it shows an error; a linked one once it has been filled in.
      name === field.name ? Boolean(current[name]) : Boolean(current[name]) || touched.current.has(name),
    )
  }

  /** Focus the first field (in the form's order) with something to fix. */
  function focusFirst(form: HTMLFormElement, errors: FieldErrors) {
    const first = Array.from(form.elements).find((el) => {
      const name = (el as HTMLInputElement).name
      return name && errors[name]?.length
    }) as HTMLInputElement | undefined
    if (first) setFocusRequest({ name: first.name })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    const form = event.currentTarget
    formRef.current = form
    const values = valuesOf(form)
    serverErrors.current.clear()

    const parsed = schema.safeParse(values)
    if (!parsed.success) {
      const errors = z.flattenError(parsed.error).fieldErrors as FieldErrors
      // Everything has now been looked at: keep each field checked as it changes.
      for (const name of Object.keys(values)) touched.current.add(name)
      setFieldErrors(errors)
      setFormError(null)
      focusFirst(form, errors)
      return
    }

    inFlight.current = true
    setPending(true)
    setFieldErrors({})
    setFormError(null)
    setErrorCode(null)
    try {
      await submit(parsed.data)
    } catch (error) {
      setErrorCode(error instanceof ApiError ? error.code : null)
      // Only fields this form shows: a message about one it doesn't would vanish without a trace.
      const shown =
        error instanceof ApiError
          ? Object.entries(error.fields).filter(([name, messages]) => messages?.length && form.elements.namedItem(name))
          : []
      if (shown.length) {
        const errors: FieldErrors = {}
        for (const [name, messages] of shown) {
          errors[name] = messages
          serverErrors.current.set(name, { value: values[name], messages: messages! })
        }
        setFieldErrors(errors)
        focusFirst(form, errors)
      } else if (error instanceof ApiError && error.code === 'validation_error') {
        // The server disliked something the form doesn't show (a key it made): nothing for the person to fix.
        setFormError('Something didn’t go through as expected. Please try again.')
      } else {
        setFormError(error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.')
      }
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  /** First error for a field, for display under its input. */
  const errorFor = (field: string) => fieldErrors[field]?.[0]

  const formProps = {
    ref: formRef,
    onSubmit: (event: FormEvent<HTMLFormElement>) => void handleSubmit(event),
    onBlur,
    onInput,
    noValidate: true,
  }

  return { formProps, formRef, handleSubmit, errorFor, errorCode, formError, pending }
}
