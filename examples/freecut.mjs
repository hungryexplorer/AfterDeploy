// FreeCut's dialog can be preloaded on idle. Crossing the release at the
// final export button exercises the real worker, even with a warm dialog.
export default async function ({ page, deploy, check }) {
  const title = 'Meet me at the harbor'
  await page.goto('/projects/new')
  await page.fill('#name', 'Open tab test')
  await page.getByText('Custom Size', { exact: true }).click()
  await page.fill('#width', '480')
  await page.fill('#height', '270')
  await page.getByRole('button', { name: 'Create Project' }).click()
  await page.locator('[data-tooltip="Text"]').click()
  await page.getByText('Add Text', { exact: true }).click()
  await page.getByText('Media', { exact: true }).last().click()
  const text = page.getByPlaceholder('Enter text...')
  await text.fill(title)
  await text.blur()

  // Mark a very short in/out range and use the open WebM container.
  for (const key of ['i', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'o']) {
    await page.keyboard.press(key)
  }
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Export Video' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Render whole project', { exact: true }).waitFor()
  await dialog.locator('#container').click()
  await page.getByRole('option', { name: /WebM/ }).click()
  await deploy.switchToNextVersion()
  await dialog.getByRole('button', { name: 'Export Video', exact: true }).click()

  const success = dialog.getByText('Video exported successfully!', { exact: true })
  const failure = dialog.getByText('Export failed', { exact: true })
  await check('Export completed on the first attempt', async () => {
    await success.or(failure).waitFor({ timeout: 12000 })
    return await success.isVisible() && await dialog.getByRole('button', { name: 'Download' }).isVisible()
  })
  await check('Edited title available after success or Save & Reload', async () => {
    if (!await success.isVisible()) {
      await failure.waitFor()
      // The modal must close before the recovery prompt can be clicked.
      await dialog.getByRole('button', { name: 'Close', exact: true }).first().click()
      const save = page.getByRole('button', { name: 'Save & Reload' }).first()
      await save.waitFor({ timeout: 1500 })
      await Promise.all([page.waitForEvent('domcontentloaded'), save.click()])
    }
    await page.getByText(title, { exact: true }).first().waitFor()
    return true
  })
}
