// Keep one certification warm. Visit a changed one, then use the top navigation
// directly. The home button clears the error and would hide the second bug.
export default async function certops({ page, deploy, check }) {
  await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 15000 })
  const warm = 'aws-saa'
  const bank = page.locator('.bank-item').first()
  await page.locator('[data-action="open-bank"][data-cert-id="' + warm + '"]').click()
  await bank.waitFor()
  const firstQuestion = await bank.locator('summary').innerText()
  await page.locator('nav [data-action="go-home"]').click()
  const open = page.locator('[data-action="open-cert"][data-cert-id="aws-dva"]').first()
  await open.waitFor()

  await deploy.switchToNextVersion()
  await open.click()
  await check('The DVA study module opens', async () => {
    const ready = page.locator('.mode-card-bank[data-cert-id="aws-dva"]')
    await ready.or(page.getByText('Could not load content', { exact: true })).first().waitFor()
    return ready.isVisible()
  })

  await check('Question Bank returns to the cached SAA questions', async () => {
    await page.locator('nav [data-action="open-bank"]').click()
    await bank.waitFor({ timeout: 2500 })
    return await page.locator('#bank-cert').inputValue() === warm &&
      await bank.locator('summary').innerText() === firstQuestion
  })
}
