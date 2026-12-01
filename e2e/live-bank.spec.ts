import { expect, test } from '@playwright/test'
import { signInAsDemo, uniqueEmail } from './support'

// This server has the live-bank flag on for everyone, and a stand-in bank API behind it
// (playwright.config.ts, e2e/fake-bank-api.mjs): the same build as the others, switched by a flag.

test('an account with the live-bank flag gets its transactions from the bank API, through ORORA’s server', async ({ page }) => {
  const bankRequests: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/api/bank/')) bankRequests.push(pathname)
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByRole('textbox', { name: 'Full name' }).fill('Lerato Live')
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('lerato'))
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('a long enough phrase')
  await page.getByRole('textbox', { name: 'Retype password' }).fill('a long enough phrase')
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByRole('checkbox', { name: 'I’ve saved it somewhere safe' }).check()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /^Not now/ }).click()
  await expect(page).toHaveURL(/\/dashboard$/)

  await page.getByRole('link', { name: 'Transactions' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Live Bank Coffee' })).toHaveCount(1)
  expect(bankRequests).toContain('/api/bank/transactions')
})

test('the demo account stays on the simulated bank, whatever the flag says', async ({ page }) => {
  const bankRequests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/bank/')) bankRequests.push(request.url())
  })
  await signInAsDemo(page)
  await expect(page.getByRole('region', { name: 'At a glance' })).toBeVisible()
  await page.getByRole('link', { name: 'Transactions' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Live Bank Coffee' })).toHaveCount(0)
  expect(bankRequests).toEqual([])
})
