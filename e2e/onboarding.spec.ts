import { expect, test } from '@playwright/test'
import { expectAccessible, uniqueEmail } from './support'

// Sign-up's "Connect your bank now?": the bank's identity check (simulated FICA), then the link itself.

test('saying yes on sign-up leads through the identity check to a linked bank', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByRole('textbox', { name: 'Full name' }).fill('Sipho Dlamini')
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('sipho'))
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('a long enough phrase')
  await page.getByRole('textbox', { name: 'Retype password' }).fill('a long enough phrase')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /^Yes, connect my bank/ }).click()

  await page.getByRole('checkbox', { name: 'I’ve saved it somewhere safe' }).check()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'First, confirm it’s you' })).toBeVisible()

  // Step 1: names start from the account's; the ID number is checked as it's typed in, and read back.
  await expect(page.getByRole('textbox', { name: 'First names' })).toHaveValue('Sipho')
  await expect(page.getByRole('textbox', { name: 'Surname' })).toHaveValue('Dlamini')
  const idNumber = page.getByRole('textbox', { name: 'ID number' })
  await idNumber.fill('8001015009088')
  await idNumber.blur()
  await expect(page.getByText('This ID number doesn’t add up. Check for a mistyped digit.')).toBeVisible()
  await idNumber.fill('800101 5009 087')
  await expect(page.getByText('Born 1 Jan 1980 · South African citizen')).toBeVisible()
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Continue' }).click()

  // Step 2: where they live; nothing moves on until it's all there.
  await expect(page.getByRole('heading', { name: 'Where you live' })).toBeFocused()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('textbox', { name: 'Street address' })).toBeFocused()
  await page.getByRole('textbox', { name: 'Street address' }).fill('12 Long Street')
  await page.getByRole('textbox', { name: 'Suburb' }).fill('Gardens')
  await page.getByRole('textbox', { name: 'City or town' }).fill('Cape Town')
  await page.getByRole('combobox', { name: 'Province' }).click()
  await page.getByRole('option', { name: 'Western Cape' }).click()
  await page.getByRole('textbox', { name: 'Postal code' }).fill('8001')
  await page.getByRole('textbox', { name: 'Mobile number' }).fill('082 123 4567')
  await page.getByRole('button', { name: 'Continue' }).click()

  // Step 3: the declarations, each one tap, and consent.
  await expect(page.getByRole('heading', { name: 'A few questions' })).toBeFocused()
  await page.getByRole('combobox', { name: 'Where does your money mostly come from?' }).click()
  await page.getByRole('option', { name: 'A salary or wages' }).click()
  await page.getByRole('group', { name: /pay tax in a country other/ }).getByText('No', { exact: true }).click()
  await page.getByRole('group', { name: /prominent public role/ }).getByText('No', { exact: true }).click()
  await page.getByRole('checkbox', { name: /These details are true/ }).check()
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Check my details' }).click()

  await expect(page.getByText('You’re verified')).toBeVisible()
  await expect(page.getByText(/^Reference FICA-[0-9A-F]{8}$/)).toBeVisible()
  await page.getByRole('button', { name: 'Choose your bank' }).click()

  // Verified, so the dialog goes straight to the banks.
  const dialog = page.getByRole('dialog', { name: 'Connect a bank' })
  await dialog.getByRole('button', { name: 'Capitec' }).click()
  await dialog.getByRole('checkbox', { name: 'I agree to share this information with ORORA' }).check()
  await dialog.getByRole('button', { name: 'Continue to Capitec' }).click()
  await dialog.getByRole('button', { name: 'Approve read-only access' }).click()
  await dialog.getByRole('button', { name: /^Link \d+ accounts?$/ }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()

  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { level: 1, name: /, Sipho$/ })).toBeVisible()
})

test('a passport needs a date of birth and an expiry still to come', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByRole('textbox', { name: 'Full name' }).fill('Amara Okafor')
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('amara'))
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('a long enough phrase')
  await page.getByRole('textbox', { name: 'Retype password' }).fill('a long enough phrase')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /^Yes, connect my bank/ }).click()
  await page.getByRole('checkbox', { name: 'I’ve saved it somewhere safe' }).check()
  await page.getByRole('button', { name: 'Continue' }).click()

  await page.getByRole('radio', { name: 'Passport' }).check({ force: true })
  await page.getByRole('textbox', { name: 'Passport number' }).fill('A1234567')
  await page.getByRole('textbox', { name: 'Expiry date' }).fill('2020-01-01')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Choose the country that issued your passport.')).toBeVisible()
  await expect(page.getByText('This passport has expired. Use one that’s still valid.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Your ID' })).toBeVisible()
})
