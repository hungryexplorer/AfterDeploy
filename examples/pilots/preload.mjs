// Observe an actual resource event before implementing a recovery policy.
// No request interception, app code, storage, or network outside loopback.
import { once } from 'node:events'
import { createServer } from 'node:http'
import { chromium } from 'playwright'

const channel = process.argv[2] ?? 'chromium'
if (!['chrome', 'chromium', 'msedge'].includes(channel)) throw new Error('Expected a Chromium channel')
const server = createServer((request, response) => {
  const path = request.url.split('?')[0]
  const script = path.endsWith('/ok.js')
  const type = script ? 'text/javascript' : 'text/html'
  response.setHeader('Cache-Control', 'no-store')
  if (path.startsWith('/strict/')) response.setHeader('X-Content-Type-Options', 'nosniff')
  response.writeHead(200, { 'Content-Type': type + '; charset=utf-8' })
  response.end(script ? 'export default 1' : '<!doctype html><title>HTML shell</title>')
})

// Run in the page. Sample at dispatch time, when a window capture handler
// must decide whether it has enough evidence to recover.
function observe({ kind, path }) {
  return new Promise((resolve, reject) => {
    const url = new URL(path + '?kind=' + kind, location.href).href
    const el = document.createElement(kind === 'module' ? 'script' : 'link')
    if (kind === 'module') {
      el.type = 'module'
      el.src = url
    } else {
      el.rel = kind
      if (kind === 'preload') el.as = 'script'
      el.href = url
    }
    const timer = setTimeout(() => reject(new Error('No resource event for ' + url)), 10000)
    function inspect(event) {
      if (event.target !== el) return
      const entry = performance.getEntriesByName(url, 'resource').at(-1)
      clearTimeout(timer)
      window.removeEventListener('error', inspect, true)
      el.removeEventListener('load', inspect)
      resolve({ kind, path, event: event.type, tag: el.tagName,
        initiatorType: entry?.initiatorType, contentType: entry?.contentType,
        responseStatus: entry?.responseStatus })
    }
    window.addEventListener('error', inspect, true)
    el.addEventListener('load', inspect)
    document.head.append(el)
  })
}

let browser
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  browser = await chromium.launch(channel === 'chromium' ? {} : { channel })
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:' + server.address().port)
  console.log(channel, browser.version())
  const rows = []
  for (const kind of ['modulepreload', 'module', 'preload']) {
    for (const path of ['/strict/fallback.js', '/plain/fallback.js', '/strict/ok.js']) {
      rows.push(await page.evaluate(observe, { kind, path }))
    }
  }
  console.table(rows)
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}
