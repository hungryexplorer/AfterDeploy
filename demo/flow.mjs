const message = 'The lighthouse opens at six. Meet me at the harbor before sunrise.'

export async function preview({ page, deploy, check }, route = '/') {
  await page.goto(route)
  await page.fill('#draft', message)
  await deploy.switchToNextVersion()
  await page.click('#preview')

  await check('Preview opened on first click', async () => {
    await page.locator('#result').waitFor({ state: 'visible', timeout: 2000 })
    return await page.textContent('#result') === message
  })
  await check('Draft preserved', async () => await page.inputValue('#draft') === message)
}

export default preview
