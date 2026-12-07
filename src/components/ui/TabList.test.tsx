import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { TabList } from './TabList'

const TABS = [
  { id: 'spending', label: 'Spending' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'goals', label: 'Goals' },
] as const

type Tab = (typeof TABS)[number]['id']

function Tabs() {
  const [value, setValue] = useState<Tab>('spending')
  return <TabList tabs={[...TABS]} value={value} onChange={setValue} label="Sections" idPrefix="t" />
}

const selected = () => screen.getAllByRole('tab').filter((tab) => tab.getAttribute('aria-selected') === 'true')

describe('TabList', () => {
  it('is one tab stop: only the selected tab can be tabbed to', () => {
    render(<Tabs />)
    expect(screen.getByRole('tablist', { name: 'Sections' })).toBeTruthy()
    expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([0, -1, -1])
    expect(screen.getByRole('tab', { name: 'Spending' }).getAttribute('aria-controls')).toBe('t-panel-spending')
  })

  it('selects and focuses with the arrow keys, wrapping at either end', async () => {
    const user = userEvent.setup()
    render(<Tabs />)

    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Spending' }))

    await user.keyboard('{ArrowRight}')
    expect(selected().map((tab) => tab.textContent)).toEqual(['Budgets'])
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Budgets' }))

    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(selected().map((tab) => tab.textContent)).toEqual(['Goals'])
  })

  it('goes to the first and last tab with Home and End', async () => {
    const user = userEvent.setup()
    render(<Tabs />)

    await user.tab()
    await user.keyboard('{End}')
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Goals' }))
    await user.keyboard('{Home}')
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Spending' }))
  })
})
