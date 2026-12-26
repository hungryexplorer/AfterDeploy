// IT Tools v2024.5.13-a0bc346 → v2024.10.22-7ca5933
export default async function ({ page, deploy, check }) {
  await page.goto('/')
  // Both releases list the tool in the sidebar and as a card on the home page.
  const card = page.locator('a[href="/json-to-yaml-converter"]:visible').last()
  await card.waitFor()
  await deploy.switchToNextVersion()
  await card.click()

  await check('Convert JSON to YAML in the open tab', async () => {
    await page.locator('textarea[data-test-id="input"]').fill('{"afterdeploy":42}', { timeout: 2000 })
    await page.getByText('afterdeploy: 42', { exact: true }).waitFor({ timeout: 2000 })
    return true
  })
}
