import { test, expect } from '@playwright/test'
import { clearState, STORAGE_KEYS } from './fixtures/localstorage'

// Run against a production build with CALINO_ENABLE_SW=true. Never connect to a live account.
const staticUrl = process.env.CALINO_TEST_STATIC_URL

test('the installed app keeps public assets and unopened routes offline', async ({
  page,
  context,
}) => {
  test.skip(!staticUrl, 'CALINO_TEST_STATIC_URL must point to a production build')
  await clearState(page)
  await page.goto(`${staticUrl}/week`)
  await expect(page.locator('[data-component="header"]')).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

  const assets = ['/web-app-manifest-512x512.png', '/themes/bauhaus.css']
  if (process.env.CALINO_TEST_BRAND_ASSET) assets.push(process.env.CALINO_TEST_BRAND_ASSET)
  for (const asset of assets) {
    await expect
      .poll(() =>
        page.evaluate(async (path) => {
          const cached = await caches.match(new URL(path, location.origin).href)
          return cached?.ok ?? false
        }, asset)
      )
      .toBe(true)
  }

  await context.setOffline(true)
  for (const asset of assets) {
    expect(await page.evaluate(async (path) => (await fetch(path)).ok, asset)).toBe(true)
  }
  await page.goto(`${staticUrl}/settings`)
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
})

test('an upgraded app opens offline without mixing cached builds', async ({ page, context }) => {
  test.skip(!staticUrl, 'CALINO_TEST_STATIC_URL must point to a production build')
  await clearState(page)
  // Visit a static file so the old caches predate registration of the new worker.
  await page.goto(`${staticUrl}/calino-icon.svg`)
  await page.evaluate(async () => {
    for (const name of ['calino-deadbeef', 'other-app']) {
      const cache = await caches.open(name)
      for (const path of ['/', '/week']) {
        await cache.put(
          path,
          new Response('Old app shell', { headers: { 'Content-Type': 'text/html' } })
        )
      }
    }
  })
  await page.goto(`${staticUrl}/month`)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await expect(page.getByRole('button', { name: 'Opened from cache' })).toHaveCount(0)
  await context.setOffline(true)
  await page.close()

  const cold = await context.newPage()
  await cold.setViewportSize({ width: 375, height: 812 })
  await cold.goto(`${staticUrl}/week`)
  await expect(cold.locator('[data-component="header"]')).toBeVisible()
  const cloud = cold.getByRole('button', { name: 'Opened from cache' })
  await expect(cloud).toBeInViewport()
  await cloud.click()
  await expect(cold.getByText('Opened from cache · No successful sync recorded')).toBeVisible()
  await cold.goto(`${staticUrl}/?offline=1`)
  await expect(cold.locator('[data-component="header"]')).toBeVisible()
  await expect(cloud).toBeVisible()
  // An individual write or a failed refresh may be newer than the last complete sync.
  await cold.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify([
        {
          id: 'test',
          lastSyncAt: new Date(2026, 0, 4, 16, 0).toISOString(),
          lastSuccessfulSyncAt: new Date(2026, 0, 3, 12, 34).toISOString(),
        },
      ])
    )
  }, STORAGE_KEYS.accounts)
  await cloud.click()
  await expect(cold.getByText(/Last sync: Jan 3, 2026 12:34/)).toBeVisible()
  await context.setOffline(false)
  await expect(cloud).toHaveCount(0)
  const names = await cold.evaluate(() => caches.keys())
  expect(names).not.toContain('calino-deadbeef')
  expect(names).toContain('other-app')
})
