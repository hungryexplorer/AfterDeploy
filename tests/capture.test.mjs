import test from 'node:test'
import assert from 'node:assert/strict'
import { capture } from '../src/capture.mjs'

const frameError = new Error('page.screenshot: Protocol error (Page.captureScreenshot): Unable to capture screenshot')

function fakePage(failures, closed = false) {
  const calls = []
  return {
    calls, isClosed: () => closed,
    async screenshot(options) {
      calls.push(options)
      if (failures.length) throw failures.shift()
    },
  }
}

test('retry a transient Chromium capture once without resetting its deadline', async () => {
  const page = fakePage([frameError])
  assert.equal(await capture(page, 'after.png'), true)
  assert.deepEqual(page.calls[0], { path: 'after.png', timeout: 5000 })
  assert.equal(page.calls.length, 2)
  assert.equal(page.calls[1].path, 'after.png')
  assert.ok(page.calls[1].timeout > 0 && page.calls[1].timeout < page.calls[0].timeout)
  const healthy = fakePage([])
  assert.equal(await capture(healthy, 'before.png'), false)
  assert.equal(healthy.calls.length, 1)
})

test('a second failure, an unrelated error or a closed tab still fails the capture', async () => {
  const failed = fakePage([frameError, frameError])
  await assert.rejects(capture(failed, 'after.png'), frameError)
  assert.equal(failed.calls.length, 2)
  const closed = fakePage([frameError], true)
  await assert.rejects(capture(closed, 'after.png'), frameError)
  assert.equal(closed.calls.length, 1)
  const other = new Error('Cannot write the file')
  const disk = fakePage([other])
  await assert.rejects(capture(disk, 'before.png'), other)
  assert.equal(disk.calls.length, 1)
})
