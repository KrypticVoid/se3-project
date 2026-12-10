import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDLE_SIGN_OUT_MS } from '~/lib/auth'
import { keepSessionAlive, signOutInactive } from '~/lib/auth-client'
import { IDLE_WARNING_MS, markActive } from '~/lib/session-idle'
import { SessionTimeout } from './SessionTimeout'

// The server is the edge here: the idle clock, the prompt and its buttons are real.
vi.mock('~/lib/auth-client', () => ({
  keepSessionAlive: vi.fn(() => Promise.resolve()),
  logout: vi.fn(() => Promise.resolve()),
  signOutInactive: vi.fn(() => Promise.resolve()),
}))

const SECOND = 1_000
const MINUTE = 60 * SECOND
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const stayButton = () => screen.queryByRole('button', { name: 'Stay signed in' })

describe('SessionTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    // Signing in stamps the shared clock.
    markActive()
    vi.mocked(signOutInactive).mockClear()
    vi.mocked(keepSessionAlive).mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks "Still there?" a minute before, and staying keeps the session', async () => {
    render(<SessionTimeout />)
    await wait(IDLE_SIGN_OUT_MS - IDLE_WARNING_MS - SECOND)
    expect(stayButton()).toBeNull()

    await wait(2 * SECOND)
    expect(stayButton()).not.toBeNull()
    expect(screen.getByText('59 s')).toBeTruthy()

    fireEvent.click(stayButton()!)
    expect(keepSessionAlive).toHaveBeenCalledTimes(1)
    expect(stayButton()).toBeNull()
    await wait(IDLE_SIGN_OUT_MS - IDLE_WARNING_MS - SECOND)
    expect(signOutInactive).not.toHaveBeenCalled()
  })

  it('signs out once, after 15 minutes without activity', async () => {
    render(<SessionTimeout />)
    await wait(IDLE_SIGN_OUT_MS + SECOND)
    expect(signOutInactive).toHaveBeenCalledTimes(1)
    await wait(MINUTE)
    expect(signOutInactive).toHaveBeenCalledTimes(1)
  })

  it('counts moving the mouse, reading the shared clock once, not on every move', async () => {
    render(<SessionTimeout />)
    await wait(10 * MINUTE)
    const reads = vi.spyOn(Storage.prototype, 'getItem')
    for (let i = 0; i < 50; i++) fireEvent.pointerMove(window)
    expect(reads).toHaveBeenCalledTimes(1)
    expect(keepSessionAlive).toHaveBeenCalledTimes(1)
    reads.mockRestore()
    await wait(10 * MINUTE)
    expect(stayButton()).toBeNull()
    expect(signOutInactive).not.toHaveBeenCalled()
  })

  it('counts activity in another tab of this browser', async () => {
    render(<SessionTimeout />)
    await wait(10 * MINUTE)
    // Another tab stamps the shared clock.
    markActive()
    await wait(10 * MINUTE)
    expect(stayButton()).toBeNull()
    expect(signOutInactive).not.toHaveBeenCalled()
  })
})
