import { expect, test } from '@playwright/test'
import { signInAsDemo } from './support'

// The mock bank answers in the page (src/mocks). These go through its writes: path parameters,
// POST and PATCH bodies, DELETE, and a multipart upload.

test('a bank connects through consent and approval, then is removed', async ({ page }) => {
  await signInAsDemo(page)
  await page.goto('/dashboard/accounts')
  await page.getByRole('button', { name: 'Connect a bank' }).click()

  const dialog = page.getByRole('dialog', { name: 'Connect a bank' })
  await dialog.getByRole('button', { name: 'Capitec' }).click()
  await dialog.getByRole('checkbox', { name: 'I agree to share this information with ORORA' }).check()
  await dialog.getByRole('button', { name: 'Continue to Capitec' }).click()
  await dialog.getByRole('button', { name: 'Approve read-only access' }).click()
  // The bank offers a few accounts (how many varies), all chosen to start with.
  const offered = dialog.getByRole('group', { name: /Capitec offered these accounts/ }).getByRole('checkbox')
  await expect(offered.first()).toBeChecked()
  await dialog.getByRole('button', { name: /^Link \d+ accounts?$/ }).click()
  await expect(dialog.getByText('Capitec is connected')).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()

  const banks = page.getByRole('region', { name: 'Banks' })
  const capitec = banks.getByRole('listitem').filter({ has: page.getByText('Capitec', { exact: true }) })
  await expect(capitec).toContainText('Capitec everyday')

  // Removing asks first, in place, with Keep focused so Enter can't remove it by accident.
  await capitec.getByRole('button', { name: 'Remove' }).click()
  const ask = capitec.getByRole('group', { name: /^Remove Capitec\?/ })
  await expect(ask.getByRole('button', { name: 'Keep' })).toBeFocused()
  await ask.getByRole('button', { name: 'Remove Capitec' }).click()
  await expect(banks.getByText('Capitec', { exact: true })).toHaveCount(0)
  await expect(banks.getByText('ORORA Bank')).toBeVisible()
})

test('a CSV statement is read, reviewed and imported', async ({ page }) => {
  await signInAsDemo(page)
  await page.goto('/dashboard/accounts')
  await page.getByRole('button', { name: 'Upload a statement' }).click()

  const dialog = page.getByRole('dialog', { name: 'Upload a statement' })
  const csv = ['Date,Description,Amount', '2026-11-03,Kloof Street Bakery,-123.45', '2026-11-05,Salary ACME,18500.00', '2026-11-07,Engen Garage,-650.00'].join('\n')
  await dialog.locator('input[type=file]').setInputFiles({ name: 'capitec-nov.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })

  const rows = dialog.getByRole('table', { name: 'Transactions found in capitec-nov.csv' }).getByRole('row')
  await expect(rows).toHaveCount(4) // the header and three transactions
  await expect(dialog.getByText('3 of 3 selected · R 773,45 out · R 18 500,00 in')).toBeVisible()
  await dialog.getByRole('button', { name: 'Import 3' }).click()
  await expect(dialog).toBeHidden()

  await expect(page.getByRole('region', { name: 'Statements' })).toContainText('Capitec account')
})
