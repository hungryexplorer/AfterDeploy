import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { startHost } from '../src/host.mjs'

const oldChunk = '/assets/report-DAkgE3bn.js'
const htmlA = '<h1>Before</h1>'
const htmlB = '<h1>After</h1>'

async function fixture(t, mode) {
  const temp = resolve(tmpdir())
  const root = await mkdtemp(join(temp, 'afterdeploy-host-'))
  let host
  t.after(async () => {
    await host?.close()
    assert.equal(dirname(root), temp)
    assert.match(basename(root), /^afterdeploy-host-\w+$/)
    await rm(root, { recursive: true, force: true })
  })
  const from = join(root, 'a')
  const to = join(root, 'b')
  for (const [name, text] of Object.entries({
    'a/index.html': htmlA,
    'a/details/index.html': 'detail page',
    'a/old.html': 'old page',
    ['a' + oldChunk]: 'export default 1',
    'a/assets/common.css': 'a{}',
    'a/.env': 'hidden',
    'b/index.html': htmlB,
    'b/assets/common.css': 'b{}',
    'b/assets/lazy module.mjs': 'export default 2',
    'b/assets/core.0123abcdef.wasm': 'wasm bytes',
    'b/manifest.json': '{}',
    'outside/private.txt': 'outside',
  })) {
    const file = join(root, name)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, text)
  }
  host = await startHost({ from, to, mode })
  return { ...host, from, to, root }
}

test('one loopback origin switches builds and records bare MIME types without query strings', async t => {
  const host = await fixture(t, '404')
  assert.match(host.origin, /^http:\/\/127\.0\.0\.1:\d+$/)
  const page = await fetch(host.origin)
  assert.equal(page.headers.get('cache-control'), 'no-store')
  assert.equal(await page.text(), htmlA)
  const chunk = await fetch(host.origin + oldChunk + '?v=1')
  assert.match(chunk.headers.get('cache-control'), /immutable/)
  assert.equal(await chunk.text(), 'export default 1')
  host.switchToNext()
  host.switchToNext()
  assert.equal(await (await fetch(host.origin + '/index.html')).text(), htmlB)
  const missing = await fetch(host.origin + oldChunk + '?v=2')
  assert.equal(missing.status, 404)
  assert.equal(missing.headers.get('cache-control'), 'no-store')
  assert.equal(await missing.text(), '')
  assert.deepEqual(host.requests, [
    { phase: 'before', path: '/', status: 200, mime: 'text/html', source: 'from' },
    { phase: 'before', path: oldChunk, status: 200, mime: 'text/javascript', source: 'from' },
    { phase: 'after', path: '/index.html', status: 200, mime: 'text/html', source: 'to' },
    { phase: 'after', path: oldChunk, status: 404, mime: 'text/plain', source: 'missing' },
  ])
  await host.close()
  await host.close()
})

test('SPA routes fall back to the active shell unless a nested index exists', async t => {
  const host = await fixture(t, '404')
  assert.equal(await (await fetch(host.origin + '/details/')).text(), 'detail page')
  assert.equal(await (await fetch(host.origin + '/dashboard/12')).text(), htmlA)
  host.switchToNext()
  assert.equal(await (await fetch(host.origin + '/details/')).text(), htmlB)
  assert.deepEqual(host.requests.map(r => r.source), ['from', 'fallback', 'fallback'])
})

test('html mode reproduces a missing chunk with HTTP 200 and an HTML body', async t => {
  const host = await fixture(t, 'html')
  host.switchToNext()
  const res = await fetch(host.origin + oldChunk)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /^text\/html/)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal(await res.text(), htmlB)
  assert.deepEqual(host.requests, [
    { phase: 'after', path: oldChunk, status: 200, mime: 'text/html', source: 'fallback' },
  ])
})

test('retain only fills gaps after deployment and never revives old pages', async t => {
  const host = await fixture(t, 'retain')
  assert.equal((await fetch(host.origin + '/manifest.json')).status, 404)
  host.switchToNext()
  assert.equal(await (await fetch(host.origin + oldChunk)).text(), 'export default 1')
  const current = await fetch(host.origin + '/assets/common.css')
  assert.equal(await current.text(), 'b{}')
  assert.equal(current.headers.get('cache-control'), 'no-store')
  assert.equal((await fetch(host.origin + '/old.html')).status, 404)
  assert.equal(await (await fetch(host.origin + '/details')).text(), htmlB)
  assert.equal(await (await fetch(host.origin + '/')).text(), htmlB)
  assert.deepEqual(host.requests.map(r => r.source),
    ['missing', 'retained', 'to', 'missing', 'fallback', 'to'])
})

test('HEAD returns asset metadata and the request log preserves encoded paths', async t => {
  const host = await fixture(t, '404')
  host.switchToNext()
  for (const [path, mime] of [
    ['/assets/common.css', 'text/css'],
    ['/assets/lazy%20module.mjs', 'text/javascript'],
    ['/assets/core.0123abcdef.wasm', 'application/wasm'],
    ['/manifest.json', 'application/json'],
  ]) {
    const res = await fetch(host.origin + path, { method: 'HEAD' })
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type').split(';')[0], mime)
    assert.ok(Number(res.headers.get('content-length')) > 0)
    assert.equal(await res.text(), '')
    assert.equal(host.requests.at(-1).path, path)
    assert.equal(host.requests.at(-1).mime, mime)
  }
})

// Send the raw path so URL normalization in fetch cannot mask a server bug.
function status(origin, path, headers = {}) {
  return new Promise((resolve, reject) => {
    request(origin, { path, headers }, res => {
      res.resume()
      resolve(res.statusCode)
    }).on('error', reject).end()
  })
}

test('even permissive fallback denies invalid paths, cross-origin access and writes', async t => {
  const host = await fixture(t, 'html')
  for (const path of ['/.env', '/%2eenv', '/../outside/private.txt', '/%2e%2e/outside/private.txt',
    '/..%5coutside/private.txt', '/%00', '/%', '//example.com', '/index.html:stream']) {
    assert.equal(await status(host.origin, path), 403, path)
  }
  assert.equal(await status(host.origin, '/', { Host: 'example.com' }), 403)
  assert.equal(await status(host.origin, '/', { Origin: 'https://example.com' }), 403)
  assert.equal(await status(host.origin, '/', { 'Sec-Fetch-Site': 'cross-site' }), 403)
  const res = await fetch(host.origin, { method: 'POST' })
  assert.equal(res.status, 405)
  assert.equal(res.headers.get('allow'), 'GET, HEAD')
  assert.ok(host.requests.every(r => r.source === 'missing'))
})

test('a junction outside either build cannot be used to serve a retained file', async t => {
  const host = await fixture(t, 'retain')
  try {
    await symlink(join(host.root, 'outside'), join(host.from, 'linked'), 'junction')
  } catch (error) {
    if (['EPERM', 'EACCES'].includes(error.code)) return t.skip('Cannot create test links here')
    throw error
  }
  assert.equal(await status(host.origin, '/linked/private.txt'), 403)
  host.switchToNext()
  assert.equal(await status(host.origin, '/linked/private.txt'), 403)
})

test('rejects unsupported mode and missing index before listening', async t => {
  const { from, to, root } = await fixture(t, '404')
  await assert.rejects(startHost({ from, to, mode: 'other' }), /Unknown serving mode/)
  await assert.rejects(startHost({ from, to: root, mode: '404' }), /Missing index\.html in to/)
})

test('a custom root document serves the home page, SPA routes and HTML fallback', async t => {
  const { from, to } = await fixture(t, '404')
  await writeFile(join(from, 'plan.html'), 'old plan')
  await writeFile(join(to, 'plan.html'), 'new plan')
  const host = await startHost({ from, to, mode: 'html', entry: 'plan.html' })
  try {
    const get = async path => (await fetch(host.origin + path)).text()
    assert.equal(await get('/'), 'old plan')
    assert.equal(await get('/plan'), 'old plan')
    assert.equal(await get('/details'), 'detail page')
    assert.equal(await get('/index.html'), htmlA)
    host.switchToNext()
    assert.equal(await get('/plan'), 'new plan')
    assert.equal(await get(oldChunk), 'new plan')
    assert.equal(host.requests.at(-1).source, 'fallback')
  } finally {
    await host.close()
  }
})

test('both builds must contain the named root HTML file', async t => {
  const { from, to } = await fixture(t, '404')
  const open = entry => startHost({ from, to, mode: '404', entry })
  await assert.rejects(open('old.html'), /Missing old\.html in to/)
  for (const invalid of [null, '', 'asset.js', 'a/b.html', '../other.html', 'C:\\x.html',
    '/plan.html', 'plan.html?k', 'plan%2fhome.html', 'con.html', '.hidden.html', ['plan.html']]) {
    await assert.rejects(open(invalid), /Expected --entry/)
  }
})
