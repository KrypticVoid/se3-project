import { useRef, useState } from 'react'
import { z } from 'zod'

type Errors = Partial<Record<string, string>>

const firstErrors = (error: z.ZodError): Errors =>
  Object.fromEntries(Object.entries(z.flattenError(error).fieldErrors as Record<string, string[] | undefined>).map(([name, list]) => [name, list?.[0]]))

/** One step of a longer form: controlled values, checked when a field is left and again as it's fixed. */
export function useStepForm<Values extends Record<string, unknown>, Out>(schema: z.ZodType<Out>, initial: Values) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [touched, setTouched] = useState<Set<string>>(new Set())
  // While a button is being pressed: an error shown on blur would push it away before the click lands.
  const holding = useRef<ReturnType<typeof setTimeout> | null>(null)

  const errorsFor = (next: Values) => {
    const parsed = schema.safeParse(next)
    return parsed.success ? {} : firstErrors(parsed.error)
  }

  /** Sets a value; a field already showing an error (or already left) is re-checked as it changes. */
  function set<K extends keyof Values & string>(name: K, value: Values[K]) {
    const next = { ...values, [name]: value }
    setValues(next)
    if (errors[name] !== undefined || touched.has(name)) {
      const now = errorsFor(next)
      setErrors((current) => ({ ...current, [name]: now[name] }))
    }
  }

  /** A button in the form is being pressed: leaving a field says nothing for a moment, and the button's own check speaks. */
  function hold() {
    if (holding.current) clearTimeout(holding.current)
    holding.current = setTimeout(() => {
      holding.current = null
    }, 600)
  }

  /** On leaving a field with something in it. */
  function leave(name: keyof Values & string) {
    if (holding.current) return
    const value = values[name]
    if ((value === '' || value === undefined) && !touched.has(name)) return
    setTouched((current) => new Set(current).add(name))
    setErrors((current) => ({ ...current, [name]: errorsFor(values)[name] }))
  }

  /** Checks everything: the parsed step, or null with every error shown and the first field focused. */
  function check(): Out | null {
    const parsed = schema.safeParse(values)
    if (parsed.success) {
      setErrors({})
      return parsed.data
    }
    const all = firstErrors(parsed.error)
    setErrors(all)
    setTouched(new Set(Object.keys(values)))
    const first = Object.keys(values).find((name) => all[name])
    if (first) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[name="${first}"], #${CSS.escape(first)}`)?.focus())
    return null
  }

  const field = <K extends keyof Values & string>(name: K) => ({
    id: name,
    value: values[name] as string,
    onChange: (event: { currentTarget: { value: string } }) => set(name, event.currentTarget.value as Values[K]),
    onBlur: () => leave(name),
    error: errors[name],
  })

  return { values, set, errors, check, field, leave, hold }
}
