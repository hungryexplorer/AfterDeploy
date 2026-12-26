// Mermaid Live Editor starts with a flowchart. The sequence renderer loads on demand.
export default async function ({ page, deploy, check }) {
  await page.goto('/edit')
  const editor = page.locator('.monaco-editor .view-lines')
  await editor.waitFor()
  await page.locator('svg.flowchart').waitFor()
  await deploy.switchToNextVersion()

  const source = 'sequenceDiagram\n    Alice->>Bob: AfterDeploy'
  await editor.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(source)

  await check('Render the new sequence diagram', async () => {
    const message = page.locator('svg[aria-roledescription="sequence"] .messageText')
    await message.waitFor({ timeout: 2500 })
    return (await message.textContent()).trim() === 'AfterDeploy'
  })
  await check('Keep the edited source in Monaco', async () => {
    // Monaco renders indentation and spaces as non-breaking spaces.
    const lines = await editor.locator('.view-line').allTextContents()
    return lines.join('\n').replaceAll('\u00a0', ' ') === source
  })
}
