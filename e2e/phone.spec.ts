import { expect, test, type Page } from '@playwright/test'
import { signInAsDemo } from './support'

/**
 * A stand-in for an iPhone's keyboard: iOS lays the keyboard over the page, shrinking only the visual
 * viewport. `window.__keyboard(px)` opens it to that height (0 closes it).
 */
async function fakeKeyboard(page: Page) {
  await page.addInitScript(() => {
    const viewport = new EventTarget()
    let covered = 0
    Object.defineProperties(viewport, {
      height: { get: () => window.innerHeight - covered },
      width: { get: () => window.innerWidth },
      offsetTop: { get: () => 0 },
      offsetLeft: { get: () => 0 },
      scale: { get: () => 1 },
    })
    Object.defineProperty(window, 'visualViewport', { get: () => viewport, configurable: true })
    Object.assign(window, {
      __keyboard: (px: number) => {
        covered = px
        viewport.dispatchEvent(new Event('resize'))
      },
    })
  })
}

const KEYBOARD = 336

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

  test('the add sheet is as tall as its question, and its buttons stay on top of the keyboard', async ({ page }) => {
    await fakeKeyboard(page)
    await signInAsDemo(page)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Add a transaction' }).click()
    const sheet = page.getByRole('dialog', { name: 'Add a transaction' })
    await sheet.getByRole('button', { name: /^Spent/ }).click()
    await expect(sheet.getByRole('textbox', { name: 'How much did you spend?' })).toBeFocused()

    const screen = page.viewportSize()?.height ?? 0
    const closed = await sheet.boundingBox()
    expect(closed?.height ?? screen, 'a short question gets a short sheet').toBeLessThan(screen * 0.6)

    // Opening in steps, as a real keyboard reports it: the sheet rides up with it, never past the top.
    const tops = await page.evaluate(async (full) => {
      const dialog = document.querySelector('dialog[open]')
      const seen: number[] = []
      for (const px of [full / 4, full / 2, (3 * full) / 4, full]) {
        ;(window as unknown as { __keyboard(px: number): void }).__keyboard(px)
        for (let i = 0; i < 4; i++) {
          await new Promise((resolve) => setTimeout(resolve, 30))
          seen.push(Math.round(dialog?.getBoundingClientRect().top ?? -1))
        }
      }
      return seen
    }, KEYBOARD)
    expect(Math.min(...tops), 'the sheet never leaves the screen').toBeGreaterThanOrEqual(0)
    expect(tops, 'it only ever moves up as the keyboard rises').toEqual([...tops].sort((a, b) => b - a))

    const next = await sheet.getByRole('button', { name: 'Next' }).boundingBox()
    expect((next?.y ?? screen) + (next?.height ?? 0), 'Next sits above the keyboard').toBeLessThanOrEqual(screen - KEYBOARD)
  })

  test('pages with tabs keep their title and tabs in place while the content scrolls', async ({ page }) => {
    // A small phone, so the overview's summary is taller than the room under its tabs.
    await page.setViewportSize({ width: 375, height: 600 })
    await signInAsDemo(page)
    const title = page.getByRole('heading', { level: 1 })
    const tabs = page.getByRole('tablist', { name: 'Overview' })
    const before = [(await title.boundingBox())?.y, (await tabs.boundingBox())?.y]

    await page.getByRole('tabpanel', { name: 'Summary' }).hover()
    await page.mouse.wheel(0, 600)
    await expect
      .poll(() => page.evaluate(() => document.querySelector('[role="tabpanel"]:not([hidden])')?.parentElement?.scrollTop ?? 0))
      .toBeGreaterThan(0)
    expect([(await title.boundingBox())?.y, (await tabs.boundingBox())?.y]).toEqual(before)
  })

  test('held sideways, a page with tabs scrolls as one column, so its content has room', async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 })
    await signInAsDemo(page)
    const panel = page.getByRole('tabpanel', { name: 'Summary' })
    const area = await panel.evaluate((el) => el.parentElement?.clientHeight ?? 0)
    expect(area, 'the content area is as tall as its content, not squeezed under the title').toBeGreaterThan(200)
  })
})
