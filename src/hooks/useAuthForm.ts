import { useEffect, useRef, useState, type FocusEvent, type FormEvent } from 'react'
import { z } from 'zod'
import { ApiError } from '~/lib/api'
import type { FieldErrors } from '~/lib/auth'
import { errorText } from '~/lib/error-text'
import * as messages from '~/paraglide/messages.js'

type Options = {
  /** Fields re-checked when another changes, once filled in: `{ password: ['confirmPassword'] }`. */
  linked?: Record<string, string[]>
}

type Values = Record<string, FormDataEntryValue>

const valuesOf = (form: HTMLFormElement): Values => Object.fromEntries(new FormData(form))

/** Account form state: a field is checked when left, then as it's fixed. Spread `formProps` on the <form>. */
export function useAuthForm<T>(schema: z.ZodType<T>, submit: (values: T) => Promise<unknown>, { linked = {} }: Options = {}) {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  // The last failure's code ('email_taken'…), for a form that offers a way forward.
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const formRef = useRef<HTMLFormElement | null>(null)
  const inFlight = useRef(false)
  // Fields left with something in them, checked on every change from then on.
  const touched = useRef(new Set<string>())
  // The server's word on a field stands until the value it was about changes.
  const serverErrors = useRef(new Map<string, { value: FormDataEntryValue | undefined; messages: string[] }>())
  // Focused once the errors have rendered and the fieldset is enabled again.
  const [focusRequest, setFocusRequest] = useState<{ name: string } | null>(null)

  useEffect(() => {
    if (!focusRequest) return
    const control = formRef.current?.elements.namedItem(focusRequest.name)
    if (control instanceof HTMLElement) control.focus()
  }, [focusRequest])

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

  function recheck(form: HTMLFormElement, names: string[], due: (name: string, current: FieldErrors) => boolean) {
    const now = problems(form)
    setFieldErrors((current) => {
      let next = current
      for (const name of names) {
        if (!due(name, current)) continue
        const fieldMessages = now[name]
        if (fieldMessages?.[0] === current[name]?.[0]) continue
        next = next === current ? { ...current } : next
        if (fieldMessages?.length) next[name] = fieldMessages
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
    // An empty field not yet filled in: nothing to say until they submit.
    if (!field.value && !touched.current.has(field.name)) return
    touched.current.add(field.name)
    const others = (linked[field.name] ?? []).filter((linkedName) => touched.current.has(linkedName))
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

  function focusFirst(form: HTMLFormElement, errors: FieldErrors) {
    const first = Array.from(form.elements).find((element) => {
      const name = (element as HTMLInputElement).name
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
          ? Object.entries(error.fields).flatMap(([name, fieldMessages]) => (fieldMessages?.length && form.elements.namedItem(name) ? [{ name, messages: fieldMessages }] : []))
          : []
      if (shown.length) {
        const errors: FieldErrors = {}
        for (const { name, messages: fieldMessages } of shown) {
          errors[name] = fieldMessages
          serverErrors.current.set(name, { value: values[name], messages: fieldMessages })
        }
        setFieldErrors(errors)
        focusFirst(form, errors)
      } else if (error instanceof ApiError && error.code === 'validation_error') {
        // The server disliked something the form doesn't show: nothing for the person to fix.
        setFormError(messages.auth_error_form_unexpected())
      } else {
        setFormError(errorText(error))
      }
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  /** For a form in parts: checks everything typed so far without sending it, and shows what's wrong. */
  function check(form: HTMLFormElement): boolean {
    formRef.current = form
    const errors = problems(form)
    for (const name of Object.keys(valuesOf(form))) touched.current.add(name)
    setFieldErrors(errors)
    setFormError(null)
    const ready = !Object.values(errors).some((fieldMessages) => fieldMessages?.length)
    if (!ready) focusFirst(form, errors)
    return ready
  }

  const errorFor = (field: string) => fieldErrors[field]?.[0]

  const formProps = {
    ref: formRef,
    onSubmit: (event: FormEvent<HTMLFormElement>) => void handleSubmit(event),
    onBlur,
    onInput,
    noValidate: true,
  }

  return { formProps, formRef, handleSubmit, check, errorFor, errorCode, formError, pending }
}
