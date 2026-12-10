import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { NewPasswordField } from './NewPasswordField'

const IDLE = '8 or more characters. A short phrase is easiest to remember.'

describe('NewPasswordField', () => {
  it('starts with the form’s hint, then rates what’s typed and reads it out', async () => {
    const user = userEvent.setup()
    render(<NewPasswordField id="password" label="Password" hint={IDLE} />)
    const input = screen.getByLabelText('Password')
    expect(screen.getByText(IDLE)).toBeTruthy()

    await user.type(input, 'quiet')
    expect(screen.getByText('3 more characters to go.')).toBeTruthy()

    await user.type(input, ' river morning')
    const live = screen.getByText('Make sure you’ll remember it: it unlocks your encrypted data.')
    expect(live.getAttribute('aria-live')).toBe('polite')
    expect(live.textContent).toBe('Password strength: Strong. Make sure you’ll remember it: it unlocks your encrypted data.')
    // The meter's hint describes the input, so it's heard on focus as well.
    expect(input.getAttribute('aria-describedby')).toBe('password-hint')
    expect(document.getElementById('password-hint')?.textContent).toContain('Strong')
  })

  it('counts the name typed into the same form, and the person’s own details passed in', async () => {
    const user = userEvent.setup()
    render(
      <form>
        <input name="name" aria-label="Full name" />
        <NewPasswordField id="password" label="Password" hint={IDLE} personal={['someone@example.test']} />
      </form>,
    )
    await user.type(screen.getByLabelText('Full name'), 'Thandi Nkosi')
    await user.type(screen.getByLabelText('Password'), 'Thandi2026')
    expect(screen.getByText(/Leave out your name and email/)).toBeTruthy()

    await user.clear(screen.getByLabelText('Password'))
    await user.type(screen.getByLabelText('Password'), 'someone@example.test')
    expect(screen.getByText(/Choose something other than your email address/)).toBeTruthy()
  })

  it('gives way to an error, which then describes the input', () => {
    render(<NewPasswordField id="password" label="Password" hint={IDLE} error="Use at least 8 characters" />)
    expect(screen.queryByText(IDLE)).toBeNull()
    expect(screen.getByLabelText('Password').getAttribute('aria-describedby')).toBe('password-error')
    expect(screen.getByText('Use at least 8 characters')).toBeTruthy()
  })
})
