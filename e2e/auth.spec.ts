import { expect, test } from '@playwright/test'
import { DEMO, signInAsDemo, uniqueEmail } from './support'

test.describe('signing in and out', () => {
  test('the demo account signs in to the overview and signs out again', async ({ page }) => {
    await signInAsDemo(page)
    await expect(page.getByRole('region', { name: 'At a glance' })).toBeVisible()

    await page.getByRole('button', { name: 'Account: Ada Demo' }).click()
    await page.getByRole('button', { name: 'Sign out' }).click()

    await expect(page).toHaveURL('/')
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
    // The session really ended: the dashboard sends us back to sign in.
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  })

  test('a wrong password is turned away with a message, and nothing opens', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('textbox', { name: 'Email' }).fill(DEMO.email)
    await page.getByRole('textbox', { name: 'Password' }).fill('not-the-password')
    await page.getByRole('button', { name: 'Sign in' }).click()

    await expect(page.getByRole('alert').filter({ hasText: 'That email and password don’t match our records.' })).toBeVisible()
    await expect(page).toHaveURL('/')
  })

  test('a new account keeps its recovery code, starts empty-handed and signs back in with its password', async ({ page }) => {
    const email = uniqueEmail('thandi')
    const password = 'a long enough phrase'

    await page.goto('/')
    await page.getByRole('button', { name: 'Create an account' }).click()
    await page.getByRole('textbox', { name: 'Full name' }).fill('Thandi Nkosi')
    await page.getByRole('textbox', { name: 'Email' }).fill(email)
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password)
    await page.getByRole('textbox', { name: 'Retype password' }).fill(password)
    await page.getByRole('button', { name: 'Continue' }).click()

    // Part 2 of sign-up: either answer creates the account.
    await expect(page.getByRole('heading', { name: 'Connect your bank now?' })).toBeFocused()
    await page.getByRole('button', { name: /^Not now/ }).click()

    // Step 1: the recovery code, shown once. Continue waits until it's kept.
    await expect(page).toHaveURL(/\/dashboard\/welcome/)
    await expect(page.getByRole('heading', { level: 1, name: 'Keep a way back in' })).toBeVisible()
    await expect(page.getByText(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){5}$/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled()
    await page.getByRole('checkbox', { name: 'I’ve saved it somewhere safe' }).check()
    await page.getByRole('button', { name: 'Continue' }).click()

    // Step 2: starting without a bank, as chosen on sign-up.
    await expect(page.getByRole('heading', { level: 1, name: 'Start without a bank' })).toBeVisible()
    await page.getByRole('button', { name: /^Start with a clean page/ }).click()
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole('heading', { level: 1, name: /, Thandi$/ })).toBeVisible()

    // Signing in again derives the keys from the password in the browser and unlocks the same data key.
    await page.getByRole('button', { name: 'Account: Thandi Nkosi' }).click()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await page.getByRole('textbox', { name: 'Email' }).fill(email)
    await page.getByRole('textbox', { name: 'Password' }).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole('heading', { level: 1, name: /, Thandi$/ })).toBeVisible()
  })
})
