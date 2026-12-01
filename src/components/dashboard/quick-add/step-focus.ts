/** Marks a step's first control: the flow focuses it on arrival, and the dialog on open. */
export const FOCUS_HERE = { 'data-step-focus': '', 'data-autofocus': '' }
export const focusHere = (yes: boolean) => (yes ? FOCUS_HERE : {})
