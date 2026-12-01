import { expect, test } from '@playwright/test'
import { signInAsDemo } from './support'

test.describe('on a phone', () => {
  test('the main navigation sits at the bottom with Add in the middle', async ({ page }) => {
    await signInAsDemo(page)
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(nav.getByRole('link')).toHaveText(['Home', 'Activity', 'Plan', 'Accounts'])
    await expect(nav.getByRole('button', { name: 'Add a transaction' })).toBeVisible()

    const box = await nav.boundingBox()
    const viewport = page.viewportSize()
    expect(box && viewport && box.y + box.height).toBeGreaterThan((viewport?.height ?? 0) - 4)
  })

  test('adding a transaction opens as a sheet that closes again', async ({ page }) => {
    await signInAsDemo(page)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add a transaction' }).click()
    const sheet = page.getByRole('dialog', { name: 'Add a transaction' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(sheet).toBeHidden()
  })

  test('no page scrolls sideways', async ({ page }) => {
    await signInAsDemo(page)
    for (const path of ['/dashboard', '/dashboard/transactions', '/dashboard/budgets', '/dashboard/accounts', '/dashboard/profile']) {
      await test.step(path, async () => {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        expect(overflow).toBeLessThanOrEqual(0)
      })
    }
  })
})
