import { expect, test } from '@playwright/test'
import { expectAccessible, signInAsDemo } from './support'

// Runs on the desktop and phone projects, in both colour schemes: contrast is checked per theme.
const PAGES = [
  { path: '/dashboard', heading: /^Good (morning|afternoon|evening), Ada$/ },
  { path: '/dashboard/transactions', heading: 'Transactions' },
  { path: '/dashboard/budgets', heading: /Budgets|Plan/ },
  { path: '/dashboard/accounts', heading: 'Accounts' },
  { path: '/dashboard/profile', heading: /Profile/ },
]

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme })

    test('the landing page has no WCAG A/AA failures', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectAccessible(page)
    })

    test('every signed-in page has no WCAG A/AA failures', async ({ page }) => {
      await signInAsDemo(page)
      for (const { path, heading } of PAGES) {
        await test.step(path, async () => {
          await page.goto(path)
          await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
          // Wait for the bank data to arrive, so the scan sees the page as people do. (Phones hide the
          // words, so they need only be there.)
          await expect(page.getByText(/synced/).first()).toBeAttached()
          await expectAccessible(page)
        })
      }
    })
  })
}
