import { expect, test } from '@playwright/test'
import { signInAsDemo } from './support'

test('a spend added by hand shows in Transactions and is still there after a reload', async ({ page }) => {
  // Unique per run, so it can't be confused with the mock bank's merchants.
  const merchant = `Kloof Street Bakery ${Date.now().toString(36)}`
  await signInAsDemo(page)

  await page.getByRole('button', { name: 'Add a transaction' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add a transaction' })
  await dialog.getByRole('button', { name: /^Spent/ }).click()
  await dialog.getByRole('textbox', { name: 'How much did you spend?' }).fill('123,45')
  await dialog.getByRole('button', { name: 'Next' }).click()
  await dialog.getByRole('combobox', { name: 'Where did you spend it?' }).fill(merchant)
  await dialog.getByRole('button', { name: 'Next' }).click()
  // When and how it was paid: today, from the first account.
  await dialog.getByRole('button', { name: 'Next' }).click()
  await expect(dialog.getByRole('heading', { name: 'Does this look right?' })).toBeVisible()
  await expect(dialog.getByText(`Spent R 123,45 at ${merchant}`)).toBeVisible()
  await dialog.getByRole('button', { name: 'Add transaction' }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByRole('status').filter({ hasText: `Added R 123,45 at ${merchant}` })).toBeVisible()

  await page.getByRole('link', { name: 'Transactions' }).click()
  await page.getByRole('searchbox', { name: 'Search transactions' }).fill(merchant)
  const row = page.getByRole('row').filter({ hasText: merchant })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('−R 123,45')

  // Stored encrypted on the device; a reload unlocks it again with the device key.
  await page.reload()
  await page.getByRole('searchbox', { name: 'Search transactions' }).fill(merchant)
  await expect(page.getByRole('row').filter({ hasText: merchant })).toHaveCount(1)
})
