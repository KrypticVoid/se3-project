import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { MoneyInput, type MoneyChange } from './MoneyInput'

type Seen = { text: string; cents: number | null; how: MoneyChange }

/** The parent keeps the text, as every form using MoneyInput does. */
function Amount({ seen, onEnter, onFiltered }: { seen?: Seen[]; onEnter?: () => void; onFiltered?: () => void }) {
  const [text, setText] = useState('')
  return (
    <MoneyInput
      aria-label="Amount"
      value={text}
      onEnter={onEnter}
      onFiltered={onFiltered}
      onValueChange={(next, cents, how) => {
        seen?.push({ text: next, cents, how })
        setText(next)
      }}
    />
  )
}

describe('MoneyInput', () => {
  it('keeps out letters and a third decimal, and says something was left out', async () => {
    const user = userEvent.setup()
    const onFiltered = vi.fn()
    const seen: Seen[] = []
    render(<Amount seen={seen} onFiltered={onFiltered} />)

    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '12a3,456')

    expect(screen.getByRole('textbox', { name: 'Amount' })).toHaveProperty('value', '123,45')
    expect(seen.at(-1)).toEqual({ text: '123,45', cents: 12_345, how: 'edited' })
    // Once for the letter and once for the third decimal.
    expect(onFiltered).toHaveBeenCalledTimes(2)
  })

  it('groups thousands and shows the cents when the field is left', async () => {
    const user = userEvent.setup()
    const seen: Seen[] = []
    render(<Amount seen={seen} />)

    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '1234,5')
    await user.tab()

    expect(screen.getByRole('textbox', { name: 'Amount' })).toHaveProperty('value', '1 234,50')
    expect(seen.at(-1)).toEqual({ text: '1 234,50', cents: 123_450, how: 'tidied' })
  })

  it('reads a whole formatted amount pasted in as one amount, not decimals', async () => {
    const user = userEvent.setup()
    render(<Amount />)

    await user.click(screen.getByRole('textbox', { name: 'Amount' }))
    await user.paste('R 1 234,56')

    expect(screen.getByRole('textbox', { name: 'Amount' })).toHaveProperty('value', '1 234,56')
  })

  it('hands Enter to onEnter instead of submitting the form around it', async () => {
    const user = userEvent.setup()
    const onEnter = vi.fn()
    const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault())
    render(
      <form onSubmit={(event) => onSubmit(event.nativeEvent as SubmitEvent)}>
        <Amount onEnter={onEnter} />
      </form>,
    )

    await user.type(screen.getByRole('textbox', { name: 'Amount' }), '50{Enter}')

    expect(onEnter).toHaveBeenCalledOnce()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('asks phones for the number pad and never autocompletes', () => {
    render(<Amount />)
    const input = screen.getByRole('textbox', { name: 'Amount' })
    expect(input.getAttribute('inputmode')).toBe('decimal')
    expect(input.getAttribute('autocomplete')).toBe('off')
  })
})
