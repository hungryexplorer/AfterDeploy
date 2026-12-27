import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { capture } from './capture.mjs'
import { startHost } from './host.mjs'
import { modes, summarize, verdict } from './verdict.mjs'
import { renderReport } from './report.mjs'
import { renderSummary } from './summary.mjs'

const message = err => String(err?.message ?? err).split('\n')[0].slice(0, 320)

async function openBrowser(channel) {
  if (channel && !['chromium', 'chrome', 'msedge'].includes(channel)) {
    throw new Error('Expected --channel chromium, chrome or msedge')
  }
  for (const choice of channel ? [channel] : ['chromium', 'chrome', 'msedge']) {
    try {
      const browser = await chromium.launch(choice === 'chromium' ? {} : { channel: choice })
      return { browser, choice }
    } catch (err) {
      if (channel || choice === 'msedge') {
        throw new Error('Browser launch failed. Try npx playwright install chromium. ' + message(err))
      }
    }
  }
}

async function runTab(browser, { from, to, entry, mode, flow, dir, timeout, id }) {
  const host = await startHost({ from, to, entry, mode })
  const run = {
    id, checks: [], requests: host.requests, previousOnly: host.previousOnly,
    documentLoads: 0, externalBlocked: 0, errors: [], images: {},
  }
  let context
  let timer
  try {
    context = await browser.newContext({
      baseURL: host.origin, serviceWorkers: 'block', viewport: { width: 1100, height: 690 },
      locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce', acceptDownloads: false,
    })
    context.setDefaultTimeout(Math.min(5000, timeout))
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === host.origin) return route.continue()
      run.externalBlocked++
      return route.abort('blockedbyclient')
    })
    await context.routeWebSocket('**/*', ws => ws.close())
    const page = await context.newPage()
    let state = 'start'
    const loading = new Set()
    page.on('request', req => {
      if (['script', 'stylesheet', 'worker'].includes(req.resourceType())) loading.add(req)
    })
    const finished = req => loading.delete(req)
    page.on('requestfinished', finished)
    page.on('requestfailed', finished)
    let pending = false
    const invalid = reason => {
      if (state === 'closed') throw new Error('Journey already finished')
      run.problem = reason
      throw new Error(reason)
    }
    page.on('pageerror', err => {
      if (run.errors.length < 8) run.errors.push(message(err))
    })
    page.on('response', res => {
      const request = res.request()
      // Chromium may omit both completion events for a module worker
      // rejected at the headers. No body can turn nosniff HTML into JS.
      if (loading.has(request) && res.headers()['x-content-type-options'] === 'nosniff' &&
          /^text\/html\b/i.test(res.headers()['content-type'])) {
        finished(request)
      }
      if (['switched', 'closed'].includes(state) && request.resourceType() === 'document' &&
        request.frame() === page.mainFrame()) run.documentLoads++
    })
    const snap = async when => {
      const file = id + '-' + when + '.png'
      if (await capture(page, join(dir, file))) {
        run.captureRetries ??= []
        run.captureRetries.push(when)
      }
      run.images[when] = file
    }
    const deploy = {
      async switchToNextVersion() {
        if (state !== 'start') invalid('Call deploy.switchToNextVersion() exactly once.')
        if (new URL(page.url()).origin !== host.origin) invalid('Visit the local app before switching.')
        state = 'pending'
        await snap('before')
        if (state === 'closed') invalid('Switch did not finish')
        host.switchToNext()
        state = 'switched'
      },
    }
    async function check(name, assertion) {
      if (state !== 'switched' || pending) invalid('Await the switch and each check in sequence.')
      if (typeof name !== 'string' || !name.trim() || run.checks.some(c => c.name === name) ||
          typeof assertion !== 'function') invalid('Give each check a unique name and a callback.')
      pending = true
      let value
      let error
      try {
        value = await assertion()
      } catch (err) {
        error = message(err)
        value = false
      } finally {
        pending = false
      }
      if (state === 'closed') return
      if (typeof value !== 'boolean') invalid('Check "' + name + '" must return a boolean.')
      run.checks.push({ name, ok: value, error })
      const pendingPaths = new Set([...loading].map(req => new URL(req.url()).pathname))
      run.lastCheck = {
        previousOnly: host.previousOnly.length, documentLoads: run.documentLoads,
        stillLoading: host.previousOnly.some(req => pendingPaths.has(req.path)),
      }
    }
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Journey exceeded ' + timeout + ' ms.')), timeout)
    })
    try {
      await Promise.race([flow({ page, deploy, check }), deadline])
      if (state !== 'switched' || pending || !run.checks.length) {
        invalid('Await one switch and at least one check.')
      }
    } catch (err) {
      run.problem ??= message(err) || 'Journey failed'
    } finally {
      clearTimeout(timer)
      state = 'closed'
    }
    try {
      await snap('after')
    } catch (err) {
      run.problem ??= 'Could not capture final state. ' + message(err)
    }
    return run
  } finally {
    clearTimeout(timer)
    try { await context?.close() } finally { await host.close() }
  }
}

async function outputFolder(out) {
  if (out === undefined) {
    const base = resolve('afterdeploy-report')
    await mkdir(base, { recursive: true })
    return mkdtemp(join(base, 'run-'))
  }
  const dir = resolve(out)
  await mkdir(resolve(dir, '..'), { recursive: true })
  await mkdir(dir)
  return dir
}

/** Run a journey in two control tabs and an open tab for each delivery policy. */
export async function run({ from, to, flow, mode = 'html', entry = 'index.html', out,
  channel = process.env.AFTERDEPLOY_CHANNEL, timeout = 30000, title = 'Open tab' }) {
  if (typeof flow !== 'function') throw new Error('Expected a default journey function')
  if (!from || !to) throw new Error('Pass both --from and --to build directories')
  if (!modes.includes(mode) && mode !== 'all') throw new Error('Unknown mode ' + mode)
  if (!Number.isSafeInteger(timeout) || timeout < 100 || timeout > 2147483647) {
    throw new Error('Expected a timeout between 100 and 2147483647 ms')
  }
  const dir = await outputFolder(out)
  const { browser, choice } = await openBrowser(channel)
  const cases = []
  try {
    for (const policy of mode === 'all' ? modes : [mode]) {
      const trial = (a, b, label) => runTab(browser, {
        from: a, to: b, entry, mode: policy, flow, dir, timeout, id: policy + '-' + label,
      })
      const sample = {
        mode: policy,
        before: await trial(from, from, 'AA'),
        after: await trial(to, to, 'BB'),
        transition: await trial(from, to, 'AB'),
      }
      cases.push({ ...sample, ...verdict(sample) })
    }
    const report = {
      schema: 1, title, entry, browser: choice + ' ' + browser.version(), cases, ...summarize(cases),
    }
    await writeFile(join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n')
    await writeFile(join(dir, 'summary.md'), renderSummary(report))
    await writeFile(join(dir, 'index.html'), renderReport(report))
    return { dir, report }
  } finally {
    await browser.close()
  }
}
