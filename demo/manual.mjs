// Standalone Playwright comparison for this editor only. No AfterDeploy host,
// journey callback or classifier is used. Serve only the known Vite files.
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

async function files(root) {
  const paths = new Map([['/', join(root, 'index.html')]])
  for (const name of await readdir(join(root, 'assets'))) {
    paths.set('/assets/' + name, join(root, 'assets', name))
  }
  return paths
}

export async function manual({ from, to, channel, mode, recover }) {
  const [a, b] = await Promise.all([files(from), files(to)])
  const browser = await chromium.launch(channel === 'chromium' ? {} : { channel })
  try {
    const result = []
    for (const [first, second] of [[a, a], [b, b], [a, b]]) {
      const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1100, height: 690 } })
      let active = first
      await page.route('**/*', route => {
        const { origin, pathname } = new URL(route.request().url())
        if (origin !== 'https://editor.test') return route.abort()
        let path = active.get(pathname)
        if (!path && mode === 'retain') path = first.get(pathname)
        if (!path && mode === 'html') path = active.get('/')
        return path ? route.fulfill({ path }) : route.fulfill({ status: 404, body: '' })
      })
      const message = 'The lighthouse opens at six. Meet me at the harbor before sunrise.'
      await page.goto('https://editor.test/' + (recover ? '?recover=save' : ''))
      await page.fill('#draft', message)
      active = second
      await page.click('#preview')
      const preview = page.locator('#result')
      const visible = await preview.waitFor({ timeout: 2000 }).then(() => true, err => {
        if (err.name !== 'TimeoutError') throw err
        return false
      })
      result.push([visible && await preview.textContent() === message, await page.inputValue('#draft') === message])
      await page.close()
    }
    return result
  } finally {
    await browser.close()
  }
}
