import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '~/lib/api'
import type { User } from '~/lib/auth'
import { login } from '~/lib/auth-client'
import { track } from '~/lib/analytics'
import { Login } from './Login'

// The network and analytics are the edges here: the form, its checks and its messages are real.
vi.mock('~/lib/auth-client', () => ({ login: vi.fn() }))
vi.mock('~/lib/analytics', () => ({ track: vi.fn() }))

const user = { id: 'usr_1', name: 'Thandi', email: 'thandi@example.com' } as User

function renderLogin() {
  const props = { onSuccess: vi.fn(), onSwitchToRegister: vi.fn(), onForgotPassword: vi.fn() }
  render(<Login {...props} />)
  return props
}

const email = () => screen.getByRole('textbox', { name: 'Email' })
const password = () => screen.getByLabelText('Password')
const describedText = (input: HTMLElement) => document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent

describe('Login', () => {
  beforeEach(() => {
    vi.mocked(login).mockReset()
    vi.mocked(track).mockReset()
  })

  it('says what is missing under each field, wired to it, and focuses the first', async () => {
    const ui = userEvent.setup()
    renderLogin()

    await ui.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(email().getAttribute('aria-invalid')).toBe('true')
    expect(describedText(email())).toBeTruthy()
    expect(password().getAttribute('aria-invalid')).toBe('true')
    expect(describedText(password())).toBe('Enter your password')
    await waitFor(() => expect(document.activeElement).toBe(email()))
    expect(login).not.toHaveBeenCalled()
  })

  it('signs in with the demo account and hands the user on', async () => {
    const ui = userEvent.setup()
    vi.mocked(login).mockResolvedValue(user)
    const props = renderLogin()

    await ui.click(screen.getByRole('button', { name: 'Use demo account' }))
    await ui.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(props.onSuccess).toHaveBeenCalledWith(user))
    expect(login).toHaveBeenCalledWith({ email: 'demo@orora.test', password: 'orora-demo-1' })
    expect(track).toHaveBeenCalledWith('user_logged_in')
  })

  it('shows the server’s answer as an alert and keeps what was typed', async () => {
    const ui = userEvent.setup()
    vi.mocked(login).mockRejectedValue(new ApiError('That email and password don’t match.', 'invalid_credentials'))
    const props = renderLogin()

    await ui.type(email(), 'thandi@example.com')
    await ui.type(password(), 'not-it')
    await ui.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('That email and password don’t match.'))
    expect(email()).toHaveProperty('value', 'thandi@example.com')
    expect(props.onSuccess).not.toHaveBeenCalled()
  })

  it('lets the password be shown and hidden again before sending it', async () => {
    const ui = userEvent.setup()
    renderLogin()

    await ui.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password().getAttribute('type')).toBe('text')
    await ui.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(password().getAttribute('type')).toBe('password')
  })
})
