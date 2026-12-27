// Use --entry plan.html. Importing a small track avoids any routing service.
const gpx = '<gpx version="1.1" creator="local-test"><trk><name>Test track</name><trkseg>' +
  '<trkpt lat="46.2" lon="6.12"><ele>380</ele></trkpt>' +
  '<trkpt lat="46.205" lon="6.13"><ele>391</ele></trkpt>' +
  '<trkpt lat="46.21" lon="6.132"><ele>410</ele></trkpt>' +
  '</trkseg></trk></gpx>'

export default async function nautavo({ page, deploy, check }) {
  await page.route('**/api/**', route => route.fulfill({ status: 503 }))
  await page.route('https://tiles.openfreemap.org/**', route =>
    route.request().url().includes('/styles/')
      ? route.fulfill({ json: { version: 8, sources: {}, layers: [
        { id: 'background', type: 'background', paint: { 'background-color': '#e9f1f7' } },
      ] } })
      : route.fulfill({ status: 204 }))
  await page.goto('/plan', { waitUntil: 'domcontentloaded', timeout: 15000 })
  await page.locator('html:not([data-first])').waitFor()
  await page.locator('#map canvas.maplibregl-canvas').waitFor()
  await page.locator('#import').setInputFiles({
    name: 'route.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx),
  })
  const name = page.locator('#route-name')
  await page.waitForFunction(() => document.querySelector('#route-name')?.value === 'Test track')
  const draft = 'Unsaved hillside draft'
  await name.fill(draft)
  await name.press('Tab')
  const start = await page.evaluate(() => performance.timeOrigin)
  await deploy.switchToNextVersion()

  await page.locator('#export').click()
  await page.locator('#print-route').click()
  await check('The print dialog opens', async () => {
    await page.locator('#print-dialog[open]').waitFor({ timeout: 3000 })
    return true
  })
  await check('The edited route name survives', async () => await name.inputValue() === draft)
  await check('The original document stays open', async () =>
    await page.evaluate(() => performance.timeOrigin) === start)
}
