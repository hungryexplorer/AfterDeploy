// An offline operator fixture, served entirely by Playwright.
export default async function seedAdmin({ page, deploy, check }) {
  const fixture = {
    '/api/auth/me': { id: 7, firstName: 'Test', lastName: 'Operator', role: 2, mfa: 1 },
    '/api/auth/email': { email: 'operator@example.test', proven: true, pending: null },
    '/api/auth/demo': { admin: null },
    '/api/admin/me/preferences': { version: 2, value: { language: 'en' } },
    '/api/admin/modules': { ids: ['blog'] },
    '/api/admin/blog/topics': { topics: [] },
    '/api/admin/blog/posts': { posts: [], counts: { all: 0, draft: 0, published: 0, scheduled: 0 } },
    '/api/admin/blog/newsletter': { enabled: false, lists: [], siteUrl: null },
  }
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/admin/blog/preview') {
      return route.fulfill({ json: { segments: [], headings: [], problems: [], words: 0, readingMinutes: 0 } })
    }
    return fixture[path] && route.request().method() === 'GET'
      ? route.fulfill({ json: fixture[path] })
      : route.fulfill({ status: 404, json: {} })
  })
  // The editor loads its preview independently on a timer. Finish that import
  // before the switch so its failure cannot be mistaken for a locale failure.
  const [preview] = await Promise.all([
    page.waitForResponse(response => /\/figure-preview-[\w-]+\.js$/.test(response.url()) && response.ok(),
      { timeout: 15000 }),
    page.goto('/blog/new', { waitUntil: 'domcontentloaded', timeout: 15000 }),
  ])
  await preview.finished()
  const title = page.locator('[data-e2e=admin-blog-title-field]')
  const draft = 'Unpublished winter notes'
  await title.fill(draft)
  await page.locator('[data-e2e=account-menu-button]:visible').first().click()
  await page.locator('[data-e2e=account-menu-language]').click()
  const dialog = page.locator('[data-e2e=language-dialog]')
  const german = dialog.getByRole('option', { name: 'Deutsch', exact: true })
  await german.waitFor()
  const start = await page.evaluate(() => performance.timeOrigin)
  await deploy.switchToNextVersion()
  await german.click()
  await check('The editor switches to German', async () => {
    const heading = page.locator('html[lang="de"] [data-e2e=admin-blog-editor-title]')
    await heading.filter({ hasText: 'Neuer Beitrag' }).waitFor({ timeout: 3000 })
    return true
  })
  if (await dialog.isVisible()) await page.keyboard.press('Escape')
  await check('The unsaved blog title survives', async () => await title.inputValue() === draft)
  await check('The document did not reload', async () =>
    await page.evaluate(() => performance.timeOrigin) === start)
}
