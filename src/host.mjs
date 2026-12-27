import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { basename, extname, isAbsolute, join, relative, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'

const types = new Map(Object.entries({
  html: 'text/html', htm: 'text/html', css: 'text/css',
  js: 'text/javascript', mjs: 'text/javascript', cjs: 'text/javascript',
  json: 'application/json', map: 'application/json', wasm: 'application/wasm',
  webmanifest: 'application/manifest+json', xml: 'application/xml',
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', pdf: 'application/pdf',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  avif: 'image/avif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon',
  woff: 'font/woff', woff2: 'font/woff2', otf: 'font/otf', ttf: 'font/ttf',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav',
  ogg: 'audio/ogg', vtt: 'text/vtt',
}))

function isVersioned(name) {
  // Vite's default eight-character suffix, or a longer hex fingerprint.
  const match = /[.-]([A-Za-z0-9_-]{8}|[a-f0-9]{9,64})\.[^.]+(?:\.map)?$/i.exec(name)
  return !!match && (/[A-Z0-9_-]/.test(match[1]) || /^[a-f]+$/.test(match[1]))
}

function requestPath(path) {
  if (!path.startsWith('/') || path.startsWith('//')) return null
  let decoded
  try {
    decoded = decodeURIComponent(path)
  } catch {
    return null
  }
  // Treat both POSIX and Windows special paths as invalid on every platform.
  if (/[\\:\x00-\x1f\x7f]/.test(decoded) || decoded.includes('//')) return null
  const parts = decoded.split('/').filter(Boolean)
  if (parts.some(part => part.startsWith('.') || /[. ]$/.test(part) ||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) return null
  return parts.join('/')
}

async function lookup(root, name) {
  try {
    const file = await realpath(join(root, name))
    const local = relative(root, file)
    // Check the resolved target too: a link or junction can leave the build.
    if (isAbsolute(local) || local.split(sep).some(part => part.startsWith('.'))) {
      throw Object.assign(new Error('Forbidden path'), { code: 'EACCES' })
    }
    const info = await stat(file)
    if (!info.isFile()) return null
    const mime = types.get(extname(file).slice(1).toLowerCase()) || 'application/octet-stream'
    return { file, size: info.size, mime }
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null
    throw error
  }
}

async function build(dir, label, entry) {
  if (typeof dir !== 'string' || !dir) throw new TypeError('Missing build directory: ' + label)
  const root = await realpath(dir)
  const index = await lookup(root, entry)
  if (!index || index.mime !== 'text/html') throw new Error('Missing ' + entry + ' in ' + label + ': ' + dir)
  return { root, index }
}

/** Serve two immutable build directories from one loopback origin. */
export async function startHost({ from, to, mode, entry = 'index.html' }) {
  if (!['404', 'html', 'retain'].includes(mode)) throw new Error('Unknown serving mode: ' + mode)
  if (typeof entry !== 'string' || !/^[\w-][\w.-]*\.html$/i.test(entry) ||
      requestPath('/' + entry) !== entry) {
    throw new Error('Expected --entry to name a root HTML file such as plan.html')
  }
  const [a, b] = await Promise.all([build(from, 'from', entry), build(to, 'to', entry)])
  const requests = []
  const previousOnly = []
  let switched = false
  let origin

  const server = createServer(async (req, res) => {
    // A request already in flight must finish against its original deployment.
    const after = switched
    const active = after ? b : a
    const path = req.url.split('?', 1)[0]
    let wasInPreviousBuild = false
    const reply = (status, source, asset) => {
      const mime = asset?.mime || 'text/plain'
      const immutable = asset && mime !== 'text/html' && isVersioned(basename(asset.file))
      res.writeHead(status, {
        'Content-Type': mime + (mime.startsWith('text/') ? '; charset=utf-8' : ''),
        'Content-Length': asset?.size ?? 0,
        'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        ...(status === 405 ? { Allow: 'GET, HEAD' } : {}),
      })
      const record = { phase: after ? 'after' : 'before', path, status, mime, source }
      requests.push(record)
      if (wasInPreviousBuild) previousOnly.push(record)
      if (req.method === 'HEAD' || !asset) return res.end()
      return pipeline(createReadStream(asset.file), res)
    }

    try {
      if ('http://' + req.headers.host !== origin ||
          (req.headers.origin && req.headers.origin !== origin) ||
          req.headers['sec-fetch-site'] === 'cross-site') return reply(403, 'missing')
      if (req.method !== 'GET' && req.method !== 'HEAD') return reply(405, 'missing')
      const name = requestPath(path)
      if (name === null) return reply(403, 'missing')

      let asset = !name ? active.index : await lookup(active.root, name)
      if (!asset && !extname(name)) asset = await lookup(active.root, join(name, 'index.html'))
      let source = after ? 'to' : 'from'
      if (!asset && after && extname(name)) {
        const old = await lookup(a.root, name)
        // Count a browser load, not a fetch() probe or a speculative prefetch.
        const destination = req.headers['sec-fetch-dest']
        wasInPreviousBuild = req.method === 'GET' && (
          (old?.mime === 'text/javascript' && ['script', 'worker', 'sharedworker'].includes(destination)) ||
          (old?.mime === 'text/css' && destination === 'style')
        )
        if (mode === 'retain' && old && old.mime !== 'text/html') {
          asset = old
          source = 'retained'
        }
      }
      if (!asset && (!extname(name) || mode === 'html')) {
        asset = active.index
        source = 'fallback'
      }
      if (!asset) return reply(404, 'missing')
      await reply(200, source, asset)
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy()
      const forbidden = ['EACCES', 'EPERM', 'ELOOP'].includes(error.code)
      reply(forbidden ? 403 : 500, 'missing')
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })
  origin = 'http://127.0.0.1:' + server.address().port
  let closing
  return {
    origin,
    requests,
    previousOnly,
    switchToNext() { switched = true },
    close() {
      closing ??= new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve())
        server.closeAllConnections()
      })
      return closing
    },
  }
}
