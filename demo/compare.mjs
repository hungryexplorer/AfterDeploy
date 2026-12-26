import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { resolve } from 'node:path'
import { run } from '../src/run.mjs'
import { buildDemo } from './build.mjs'
import { manual } from './manual.mjs'
import preview from './flow.mjs'
import recover from './recover.mjs'

await mkdir('.local', { recursive: true })
const builds = await buildDemo(await mkdtemp(resolve('.local/compare-')))
const scenarios = [
  ['HTML fallback', 'html', preview, builds.to, [false, false], 'FAIL'],
  ['Hard 404', '404', preview, builds.to, [false, false], 'FAIL'],
  ['Restore only', 'html', recover, builds.to, [false, true], 'FAIL'],
  ['Retained assets', 'retain', preview, builds.to, [true, true], 'PASS'],
  ['No change', 'html', preview, builds.from, [true, true], 'UNVERIFIED'],
]
const results = []
for (const [title, mode, flow, to, expected, status] of scenarios) {
  const start = performance.now()
  const { report } = await run({ from: builds.from, to, flow, title, mode })
  const middle = performance.now()
  const raw = await manual({
    from: builds.from, to, mode, recover: flow === recover, channel: report.browser.split(' ')[0],
  })
  const end = performance.now()
  const [c] = report.cases
  const actual = [c.before, c.after, c.transition].map(tab => tab.checks.map(k => k.ok))
  assert.deepEqual(raw, [[true, true], [true, true], expected], title + ' manual')
  assert.deepEqual(actual, raw, title + ' AfterDeploy')
  assert.equal(report.status, status, title)
  results.push({
    title, preview: raw[2][0], draft: raw[2][1], verdict: report.status,
    'manual ms': Math.round(end - middle), 'AfterDeploy ms': Math.round(middle - start),
  })
}
console.table(results)
console.log('Two checks agreed for every tab. Timings include browser startup and exclude Vite builds.')
