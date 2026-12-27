import { setTimeout as delay } from 'node:timers/promises'

// Chromium can reject a single frame while the tab stays live. Retry just that
// capture once within the original budget. Never repeat an action or a check.
export async function capture(page, path) {
  const timeout = 5000
  const start = performance.now()
  try {
    await page.screenshot({ path, timeout })
    return false
  } catch (error) {
    const transient = /Protocol error \(Page\.captureScreenshot\): Unable to capture screenshot/
    if (!transient.test(error.message) || page.isClosed()) throw error
    await delay(80)
    const remaining = Math.floor(timeout - (performance.now() - start))
    if (remaining < 1 || page.isClosed()) throw error
    await page.screenshot({ path, timeout: remaining })
    return true
  }
}
