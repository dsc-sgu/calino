import { test, expect } from '@playwright/test'
import { clearState, STORAGE_KEYS } from './fixtures/localstorage'

test.use({
  timezoneId: 'Europe/Saratov',
  viewport: { width: 393, height: 852 },
  hasTouch: true,
  isMobile: true,
})

test('opening a detached occurrence excludes only that entry from overlap advice', async ({
  page,
}) => {
  await clearState(page)
  await page.clock.setFixedTime(new Date('2027-01-07T12:00:00Z'))
  await page.addInitScript((keys) => {
    const settings = JSON.parse(localStorage.getItem(keys.settings)!)
    settings.state.overlapSuggestions = true
    localStorage.setItem(keys.settings, JSON.stringify(settings))
    const slot = {
      type: 'event',
      calendarId: 'default',
      isAllDay: false,
      timezone: 'Europe/Saratov',
      start: '2027-01-07T17:30:00',
      end: '2027-01-07T19:00:00',
    }
    const events = [
      {
        ...slot,
        id: 'weekly',
        title: 'Weekly review',
        recurrence: { frequency: 'weekly', interval: 1 },
      },
      {
        ...slot,
        id: 'review-override',
        title: 'Revised meeting',
        recurrenceMasterId: 'weekly',
        recurrenceId: '2027-01-07T17:30:00',
      },
      { ...slot, id: 'other', title: 'Another appointment', start: '2027-01-07T18:00:00' },
    ]
    localStorage.setItem(keys.calendar, JSON.stringify({ state: { events }, version: 2 }))
  }, STORAGE_KEYS)
  await page.goto('/day')
  await page
    .locator('[data-component="event-card"]')
    .filter({ hasText: 'Revised meeting' })
    .first()
    .click()
  const preview = page.locator('[data-component="event-preview"]')
  const scale = await page.evaluate(() => window.visualViewport?.scale)
  await preview.getByRole('button', { name: 'Open event' }).tap()
  const editor = page.locator('[data-component="modal-card"]')
  await expect(editor.locator('[data-component="event-title-input"]')).toHaveValue(
    'Revised meeting'
  )
  const hint = editor.locator('[data-component="overlap-hint"]')
  await expect(hint).toContainText('Another appointment')
  await expect(hint).not.toContainText('Revised meeting')
  await expect(editor).toBeFocused()
  expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(scale)
  await page.keyboard.press('Tab')
  await expect(editor.getByRole('button', { name: 'Focus title input' })).toBeFocused()
})
