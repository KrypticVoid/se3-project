import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Select } from './Select'

const PERIODS = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'This year' },
] as const

type Period = (typeof PERIODS)[number]['value']

function Picker({ onChange }: { onChange?: (value: Period) => void }) {
  const [value, setValue] = useState<Period>('month')
  return (
    <Select
      aria-label="Period"
      value={value}
      options={PERIODS}
      onChange={(next) => {
        onChange?.(next)
        setValue(next)
      }}
    />
  )
}

const control = () => screen.getByRole('combobox', { name: 'Period' })

describe('Select', () => {
  it('is a closed combobox showing the chosen option', () => {
    render(<Picker />)
    expect(control().textContent).toBe('This month')
    expect(control().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })

  it('opens on the chosen option, moves with the arrows and chooses with Enter', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Picker onChange={onChange} />)

    control().focus()
    await user.keyboard('{ArrowDown}')
    expect(control().getAttribute('aria-expanded')).toBe('true')
    // Opens on the current choice, which screen readers hear through aria-activedescendant.
    const active = () => document.getElementById(control().getAttribute('aria-activedescendant') ?? '')
    expect(active()?.textContent).toBe('This month')
    expect(screen.getByRole('option', { name: 'This month' }).getAttribute('aria-selected')).toBe('true')

    await user.keyboard('{ArrowDown}')
    expect(active()?.textContent).toBe('Quarter')
    await user.keyboard('{Enter}')

    expect(onChange).toHaveBeenCalledWith('quarter')
    expect(control().textContent).toBe('Quarter')
    expect(control().getAttribute('aria-expanded')).toBe('false')
  })

  it('closes on Escape without changing anything', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Picker onChange={onChange} />)

    control().focus()
    await user.keyboard('{ArrowDown}{ArrowDown}{Escape}')

    expect(control().getAttribute('aria-expanded')).toBe('false')
    expect(onChange).not.toHaveBeenCalled()
    expect(control().textContent).toBe('This month')
  })

  it('jumps to an option by its first letter, cycling through the matches', async () => {
    const user = userEvent.setup()
    render(<Picker />)

    control().focus()
    await user.keyboard('t')
    const active = () => document.getElementById(control().getAttribute('aria-activedescendant') ?? '')
    // From "This month", the next option starting with T.
    expect(active()?.textContent).toBe('This year')
    await user.keyboard('t')
    expect(active()?.textContent).toBe('This week')
  })

  it('chooses an option that is clicked', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Picker onChange={onChange} />)

    await user.click(control())
    await user.click(screen.getByRole('option', { name: 'This year' }))

    expect(onChange).toHaveBeenCalledWith('year')
    expect(control().textContent).toBe('This year')
  })
})
