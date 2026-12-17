import { expect, test } from '@playwright/test'

test('home page loads and reports the backend as healthy', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sketchly' })).toBeVisible()
  await expect(page.getByTestId('backend-status')).toHaveAttribute('data-status', 'ok', {
    timeout: 15_000,
  })
})
