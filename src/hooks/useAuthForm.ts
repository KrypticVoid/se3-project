import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import type { FieldErrors } from '~/lib/auth'
import { ApiError } from '~/lib/api'

/**
 * Form state for the sign-in and sign-up forms: validates the form data with
 * `schema`, then calls `submit`. Field errors (client or server) go next to their
 * inputs; anything else becomes a form-level message.
 */
export function useAuthForm<T>(schema: z.ZodType<T>, submit: (values: T) => Promise<unknown>) {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const parsed = schema.safeParse(Object.fromEntries(new FormData(event.currentTarget)))
    if (!parsed.success) {
      setFieldErrors(z.flattenError(parsed.error).fieldErrors as FieldErrors)
      setFormError(null)
      return
    }

    setPending(true)
    setFieldErrors({})
    setFormError(null)
    try {
      await submit(parsed.data)
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
        setFieldErrors(error.fields)
      } else {
        setFormError(error instanceof Error ? error.message : 'Something went wrong. Please try again.')
      }
    } finally {
      setPending(false)
    }
  }

  /** First error for a field, for display under its input. */
  const errorFor = (field: string) => fieldErrors[field]?.[0]

  return { handleSubmit, errorFor, formError, pending }
}
