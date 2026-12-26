import assert from 'node:assert/strict'
import test, { before, after } from 'node:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { buildDemo } from '../demo/build.mjs'
import { run } from '../src/run.mjs'
import recovery from '../demo/recover.mjs'

const temp = resolve(tmpdir())
const root = await mkdtemp(join(temp, 'afterdeploy-browser-'))
let builds

before(async () => { builds = await buildDemo(root) })
after(async () => {
  assert.equal(dirname(root), temp)
  assert.match(basename(root), /^afterdeploy-browser-\w+$/)
  await rm(root, { recursive: true, force: true })
})

function cli(flow, folder, code, extra = [], to = builds.to) {
  const output = join(root, folder)
  const result = spawnSync(process.execPath, ['bin/afterdeploy.mjs', 'test', '--from', builds.from,
    '--to', to, '--flow', flow, '--out', output, ...extra], { encoding: 'utf8', timeout: 120000 })
  assert.equal(result.status, code, result.stderr + result.stdout)
  return readFile(join(output, 'report.json'), 'utf8').then(JSON.parse)
}

test('CLI detects 200 HTML and 404 losses and proves retention succeeds', async () => {
  const report = await cli('demo/flow.mjs', 'matrix', 1, ['--mode', 'all'])
  assert.deepEqual(report.cases.map(c => c.status), ['FAIL', 'FAIL', 'PASS'])
  const expected = [['fallback', 200, 'text/html'], ['missing', 404, 'text/plain'],
    ['retained', 200, 'text/javascript']]
  for (const [i, c] of report.cases.entries()) {
    for (const control of [c.before, c.after]) {
      assert.deepEqual(control.checks.map(x => x.ok), [true, true])
      assert.equal(control.previousOnly.length, 0)
    }
    const tab = c.transition
    assert.equal(tab.previousOnly.length, 1)
    const { source, status, mime, path } = tab.previousOnly[0]
    assert.deepEqual([source, status, mime], expected[i])
    assert.match(path, /^\/assets\/preview-.+\.js$/)
    assert.equal(tab.documentLoads, i === 2 ? 0 : 1)
    assert.deepEqual(tab.checks.map(x => x.ok), [i === 2, i === 2])
    for (const file of [tab.images.before, tab.images.after]) {
      const bytes = await readFile(join(root, 'matrix', file))
      assert.equal(bytes.subarray(1, 4).toString(), 'PNG')
    }
  }
  const html = await readFile(join(root, 'matrix/index.html'), 'utf8')
  assert.match(html, /text\/html/)
  assert.match(html, /retain-AB-after\.png/)
})

test('keeping a draft without opening the preview is still a failed action', async () => {
  const { report } = await run({ ...builds, flow: recovery, out: join(root, 'recovery') })
  const { transition, status } = report.cases[0]
  assert.equal(status, 'FAIL')
  assert.deepEqual(transition.checks.map(c => c.ok), [false, true])
})

test('CLI exits zero for a verified retained chunk, including rollback', async () => {
  const report = await cli('demo/flow.mjs', 'positive', 0, ['--mode', 'retain'])
  assert.equal(report.status, 'PASS')
  const rollback = await run({ from: builds.to, to: builds.from, flow: recovery,
    mode: 'retain', out: join(root, 'rollback') })
  assert.equal(rollback.report.status, 'PASS')
  await assert.rejects(run({ ...builds, flow: recovery, out: join(root, 'positive') }), /EEXIST/)
})

test('same build on each side cannot prove coverage', async () => {
  const report = await cli('demo/flow.mjs', 'same', 2, [], builds.from)
  assert.equal(report.status, 'UNVERIFIED')
})

test('missing switch, empty checks and a broken control are inconclusive', async () => {
  const broken = async ({ page, deploy, check }) => {
    await page.goto('/')
    await deploy.switchToNextVersion()
    await page.click('#preview')
    await check('Broken assertion', async () => false)
  }
  const noCheck = async ({ page, deploy }) => {
    await page.goto('/')
    await deploy.switchToNextVersion()
  }
  for (const [i, flow] of [broken, noCheck, async () => {}].entries()) {
    const { report } = await run({ ...builds, flow, out: join(root, 'invalid-' + i) })
    assert.equal(report.exitCode, 2)
    assert.match(report.cases[0].reason, /control|one switch/)
  }
})

test('a fetch probe is not a script load, and off-origin traffic is blocked', async () => {
  await writeFile(join(builds.from, 'old.js'), 'export default 1')
  const flow = async ({ page, deploy, check }) => {
    await page.goto('/')
    await deploy.switchToNextVersion()
    await page.evaluate(() => fetch('/old.js?secret=not-stored'))
    await check('Off origin blocked', async () => page.evaluate(() =>
      fetch('https://example.invalid/').then(() => false, () => true)))
  }
  const { report } = await run({ ...builds, flow, out: join(root, 'probe') })
  assert.equal(report.status, 'UNVERIFIED')
  assert.equal(report.cases[0].transition.externalBlocked, 1)
  assert.equal(report.cases[0].transition.checks[0].ok, true)
  assert.doesNotMatch(JSON.stringify(report), /not-stored/)
})
