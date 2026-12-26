import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { resolve } from 'node:path'
import { run } from '../src/run.mjs'
import { printReport } from '../src/print.mjs'
import { buildDemo } from './build.mjs'
import flow from './flow.mjs'

await mkdir('.local', { recursive: true })
const dir = await mkdtemp(resolve('.local/demo-'))
const builds = await buildDemo(dir)
const result = await run({ ...builds, flow, mode: 'all', title: 'Preview an unsaved letter' })
printReport(result)
assert.deepEqual(result.report.cases.map(c => c.status), ['FAIL', 'FAIL', 'PASS'])
for (const c of result.report.cases) {
  assert.deepEqual(c.transition.checks.map(k => k.ok), Array(2).fill(c.mode === 'retain'))
}
console.log('Demo reproduced both regressions and verified the retained-asset control.')
console.log('Demo builds for the CLI · ' + dir)
