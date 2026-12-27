// Local, signed-out fixture. No sign-in request or real account is needed.
export default async function seedSpa({ page, deploy, check }) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/providers') return route.fulfill({ json: { providers: [] } })
    return route.fulfill({ status: path === '/api/auth/me' ? 401 : 404, json: {} })
  })
  await page.goto('/sign-in', { waitUntil: 'domcontentloaded', timeout: 15000 })
  const field = page.locator('[data-e2e=auth-form-login]')
  const draft = 'unsent@example.test'
  await field.fill(draft)
  await page.locator('[data-e2e=public-language]').click()
  const dialog = page.locator('[data-e2e=language-dialog]')
  const german = dialog.getByRole('option', { name: 'Deutsch', exact: true })
  await german.waitFor()
  const start = await page.evaluate(() => performance.timeOrigin)
  await deploy.switchToNextVersion()
  await german.click()
  await check('The sign-in screen switches to German', async () => {
    const submit = page.locator('html[lang="de"] [data-e2e=auth-form-submit]')
    await submit.filter({ hasText: 'Anmelden' }).waitFor({ timeout: 3000 })
    return true
  })
  if (await dialog.isVisible()) await page.keyboard.press('Escape')
  await check('The unsubmitted login survives', async () => await field.inputValue() === draft)
  await check('The document did not reload', async () =>
    await page.evaluate(() => performance.timeOrigin) === start)
}
