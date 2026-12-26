import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize, verdict } from '../src/verdict.mjs'
import { renderReport } from '../src/report.mjs'
import { renderSummary } from '../src/summary.mjs'

function sample() {
  const tab = id => ({
    id, checks: [{ name: 'state', ok: true }, { name: 'action', ok: true }],
    images: {}, requests: [], errors: [], previousOnly: [], documentLoads: 0,
    lastCheck: { previousOnly: id === 'AB' ? 1 : 0, documentLoads: 0, stillLoading: false },
  })
  const transition = tab('AB')
  transition.previousOnly.push({ path: '/lazy.js', status: 404, mime: 'text/plain' })
  return { mode: '404', before: tab('AA'), after: tab('BB'), transition }
}

test('a network miss alone is not a business failure', () => {
  const trial = sample()
  assert.equal(verdict(trial).status, 'PASS')
  trial.transition.checks[1].ok = false
  assert.equal(verdict(trial).status, 'FAIL')
})

test('PR Markdown contains bounded types of evidence without paths, exceptions or application values', () => {
  const c = sample()
  c.transition.errors.push('sensitive text')
  c.transition.problem = 'local error description'
  c.transition.previousOnly.push({ path: '/private-path', status: 404, mime: 'text/plain' })
  c.transition.checks = [{ name: 'Title | check\n#1 `@test`', ok: false, error: 'do not send' }]
  const md = renderSummary({ cases: [{ ...c, ...verdict(c) }], status: 'UNVERIFIED' })
  assert.match(md, /2 × 404/)
  assert.match(md, /Title ｜ check #1 ˋ@testˋ/)
  assert.match(md, /UNVERIFIED/)
  assert.doesNotMatch(md, /private-path|lazy\.js|local error description|sensitive text|do not send/)
})

test('late old requests, navigations or unfinished chunks cannot verify a journey', () => {
  for (const change of [{ previousOnly: 0 }, { documentLoads: 1 }, { stillLoading: true }]) {
    const trial = sample()
    Object.assign(trial.transition.lastCheck, change)
    assert.equal(verdict(trial).status, 'UNVERIFIED')
  }
})

test('a new uncaught error vetoes a pass but does not hide a failed check', () => {
  const trial = sample()
  trial.transition.errors.push('Chunk load error')
  assert.equal(verdict(trial).status, 'UNVERIFIED')
  trial.transition.checks[0].ok = false
  assert.equal(verdict(trial).status, 'FAIL')
})

test('both controls must pass before assigning a regression', () => {
  for (const key of ['before', 'after']) {
    const trial = sample()
    trial[key].checks[0].ok = false
    trial.transition.checks[1].ok = false
    assert.equal(verdict(trial).status, 'UNVERIFIED')
  }
})

test('a broken control is the primary diagnosis even when transition capture also failed', () => {
  const trial = sample()
  trial.after.checks[0].ok = false
  trial.transition.problem = 'Could not capture final state'
  assert.match(verdict(trial).reason, /BB failed without a release/)
  trial.after.checks[0].ok = true
  assert.match(verdict(trial).reason, /AB · Could not capture final state/)
  assert.equal(verdict(trial).status, 'UNVERIFIED')
})

test('runner errors, mismatched checks and missing evidence never turn green', () => {
  for (const key of ['before', 'after', 'transition']) {
    const trial = sample()
    trial[key].problem = 'invalid setup'
    assert.equal(verdict(trial).status, 'UNVERIFIED')
    delete trial[key].problem
    trial[key].checks.reverse()
    assert.equal(verdict(trial).status, 'UNVERIFIED')
  }
  const trial = sample()
  trial.transition.previousOnly = []
  assert.equal(verdict(trial).status, 'UNVERIFIED')
  trial.transition.checks[0].ok = false
  assert.equal(verdict(trial).status, 'UNVERIFIED')
})

test('a confirmed failure takes precedence over an inconclusive strategy', () => {
  const list = [{ status: 'PASS' }]
  assert.equal(summarize(list).exitCode, 0)
  list.push({ status: 'UNVERIFIED' })
  assert.equal(summarize(list).exitCode, 2)
  list.push({ status: 'FAIL' })
  assert.equal(summarize(list).exitCode, 1)
})

test('report escapes untrusted app errors, request paths, journey labels and title', () => {
  const c = sample()
  const input = '<script>alert("test")</script>'
  c.transition.errors.push(input)
  c.transition.requests.push({ ...c.transition.previousOnly[0], path: input })
  c.transition.checks[0].name = input
  const html = renderReport({ title: input, browser: 'browser', cases: [{ ...c, ...verdict(c) }] })
  assert.doesNotMatch(html, /<script/i)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /Content-Security-Policy/)
})
