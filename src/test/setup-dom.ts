import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Without Vitest's globals, Testing Library can't register its own clean-up between tests.
afterEach(cleanup)

// jsdom has no popover API and hides [popover] for good; show it, as Select renders options only when open.
const popovers = document.createElement('style')
popovers.textContent = '[popover] { display: block; }'
document.head.append(popovers)

// jsdom has no modal <dialog>: showing and closing set the open attribute (without the close event).
const dialogs = HTMLDialogElement.prototype as Partial<HTMLDialogElement>
dialogs.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
dialogs.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open')
}
