import { test, expect } from '@playwright/test'
import { clearState, seedAccount, STORAGE_KEYS } from './fixtures/localstorage'

test.describe('mobile UI surfaces', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })

  test('keeps the sync dot round and all account actions inside the card', async ({
    page,
    baseURL,
  }) => {
    await clearState(page)
    await seedAccount(page, {
      name: 'Calendar',
      serverUrl: `${baseURL}/mock-caldav/dav/`,
      username: 'user',
      password: 'test',
    })
    await page.addInitScript((key) => {
      const accounts = JSON.parse(localStorage.getItem(key)!)
      accounts[0].lastSyncAt = '2026-12-20T09:00:00Z'
      localStorage.setItem(key, JSON.stringify(accounts))
    }, STORAGE_KEYS.accounts)
    await page.goto('/settings?tab=caldav')
    const row = page.locator('[data-component="account-row"]')
    const status = row.getByText(/^Synced ·/)
    await expect(status).toBeVisible()
    await expect(row.getByRole('button')).toHaveCount(4)
    for (const width of [393, 320]) {
      await page.setViewportSize({ width, height: 852 })
      const dot = await status.locator(':scope > div').boundingBox()
      expect(dot!.width).toBe(dot!.height)
      expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      for (const action of await row.getByRole('button').all()) {
        await action.scrollIntoViewIfNeeded()
        await expect(action).toBeInViewport({ ratio: 1 })
      }
    }
  })

  test('stacks the cookie notice above the floating navigation', async ({ page }) => {
    await clearState(page)
    await page.goto('/month')
    await page.evaluate(() => localStorage.removeItem('calino_cookie_notice'))
    await page.reload()

    const banner = page.locator('[data-component="cookie-consent"]')
    const pill = page.locator('[data-component="floating-nav-pill"]')
    await expect(banner).toBeVisible()
    await expect(pill).toBeVisible()

    const gap = await page.evaluate(() => {
      const banner = document.querySelector('[data-component="cookie-consent"]')
      const pill = document.querySelector('[data-component="floating-nav-pill"]')
      if (!(banner instanceof HTMLElement) || !(pill instanceof HTMLElement)) return -1
      return pill.getBoundingClientRect().top - banner.getBoundingClientRect().bottom
    })

    expect(gap).toBeGreaterThanOrEqual(0)
  })

  test('keeps the ellipsis affordance and marks secondary routes current', async ({ page }) => {
    await clearState(page)
    await page.goto('/tasks')

    const more = page.locator('[data-component="nav-more"]')
    await expect(more.locator('svg')).toBeVisible()
    await expect(more).toHaveAttribute('aria-label', 'Show all views')
    await expect(more).toHaveAttribute('aria-current', 'page')
  })

  test('keeps mobile navigation controls at 44px minimum hit height', async ({ page }) => {
    await clearState(page)
    await page.goto('/month')

    const controls = page.locator(
      '[data-component="nav-pill-switcher"] button, [data-component="floating-nav-pill"] button[aria-label="Create"], [data-component="floating-nav-pill"] button[aria-label="Toggle sidebar"], button[aria-label="Previous"], button[aria-label="Next"]'
    )
    await expect(controls.first()).toBeVisible()

    const heights = await controls.evaluateAll((elements) =>
      elements.map((element) => Math.round(element.getBoundingClientRect().height))
    )

    expect(heights.length).toBeGreaterThan(0)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44)
  })

  test('leads onboarding with connecting a calendar', async ({ page }) => {
    await page.goto('/month')

    const dialog = page.getByRole('dialog', { name: 'Start with your calendar' })
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('details')).toHaveCount(0)

    const how = dialog.getByRole('button', { name: 'How?' })
    await expect(how).toHaveAttribute('aria-expanded', 'false')
    await expect(dialog.getByText(/no backend of its own/)).toBeHidden()
    await how.click()
    await expect(how).toHaveAttribute('aria-expanded', 'true')
    await expect(dialog.getByText(/no backend of its own/)).toBeVisible()

    const actions = dialog.getByRole('button').filter({ hasNotText: 'How?' })
    await expect(actions.nth(0)).toHaveText('Connect CalDAV account')
    await expect(actions.nth(1)).toHaveText('Explore Calino with sample data')
    await expect(actions.nth(2)).toHaveText('Skip for now')
    await expect(dialog.getByRole('link', { name: 'Android' })).toBeVisible()
  })
})

test.describe('narrow mobile UI surfaces', () => {
  test.use({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  })

  test('keeps bottom surfaces and the ellipsis inside a 320px viewport', async ({ page }) => {
    await clearState(page)
    await page.goto('/tasks')
    await page.evaluate(() => localStorage.removeItem('calino_cookie_notice'))
    await page.reload()
    // Measuring is a one-off read, so the three surfaces have to be there first.
    await expect(page.locator('[data-component="cookie-consent"]')).toBeVisible()
    await expect(page.locator('[data-component="floating-nav-pill"]')).toBeVisible()
    await expect(page.locator('[data-component="nav-more"]')).toBeVisible()

    const bounds = await page.evaluate(() => {
      const banner = document.querySelector('[data-component="cookie-consent"]')
      const pill = document.querySelector('[data-component="floating-nav-pill"]')
      const more = document.querySelector('[data-component="nav-more"]')
      if (
        !(banner instanceof HTMLElement) ||
        !(pill instanceof HTMLElement) ||
        !(more instanceof HTMLElement)
      ) {
        return null
      }

      const bannerRect = banner.getBoundingClientRect()
      const pillRect = pill.getBoundingClientRect()
      const moreRect = more.getBoundingClientRect()
      return {
        cookieAboveNav: pillRect.top >= bannerRect.bottom,
        pillInsideViewport: pillRect.left >= 0 && pillRect.right <= window.innerWidth,
        moreInsideViewport: moreRect.left >= 0 && moreRect.right <= window.innerWidth,
      }
    })

    expect(bounds).toEqual({
      cookieAboveNav: true,
      pillInsideViewport: true,
      moreInsideViewport: true,
    })
  })
})
