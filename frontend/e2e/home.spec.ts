import { expect, test } from './fixtures'

test('home page opens once the server answers, with no backend status shown', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sketchly' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Create Board' })).toBeEnabled()
  await expect(page.getByTestId('backend-status')).toHaveCount(0)
})

test('while the server is asleep, a full loading screen shows instead of the home page', async ({ page }) => {
  await page.route('**/api/health', (route) => route.abort())
  await page.goto('/')

  await expect(page.getByTestId('server-loading')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create Board' })).toHaveCount(0)
  await expect(page.getByTestId('server-loading')).toHaveAttribute('data-stage', 'waking', { timeout: 5_000 })

  await page.unroute('**/api/health')
  await expect(page.getByTestId('server-loading')).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Create Board' })).toBeVisible()
})
