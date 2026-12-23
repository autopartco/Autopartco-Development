// Servidor estático tipo Vercel para medir: brotli, /assets inmutable, fallback SPA, proxy /api/v1 -> backend.
// node serve.mjs --dir dist-h1 --port 5177 [--h2] [--shell file.html]
import http from 'node:http'
import http2 from 'node:http2'
import { readFileSync, existsSync, statSync } from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const args = process.argv.slice(2)
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d }
const DIR = path.resolve(opt('dir', 'dist-h1'))
const PORT = Number(opt('port', '5177'))
const H2 = args.includes('--h2')
const API = opt('api', 'http://localhost:8081')
const SHELL = opt('shell', null)
const HEADS = opt('heads', null) ? JSON.parse(readFileSync(opt('heads'), 'utf8')) : null
const SHELLS = opt('shells', null) ? JSON.parse(readFileSync(opt('shells'), 'utf8')) : null
const keyOf = (p) => p.replace(/^\/(producto|tiendas)\/.+/, '/$1/')

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' }
const cache = new Map()
function load(file) {
  if (cache.has(file)) return cache.get(file)
  let body = readFileSync(file)
  if (SHELL && file.endsWith('index.html')) body = Buffer.from(body.toString().replace('<div id="root"></div>', `<div id="root">${readFileSync(SHELL, 'utf8')}</div>`))
  const type = TYPES[path.extname(file)] ?? 'application/octet-stream'
  const compressible = /text|javascript|json|svg|manifest/.test(type)
  const br = compressible ? zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }) : null
  const entry = { body, br, type }
  cache.set(file, entry)
  return entry
}

async function proxy(req, res) {
  const origin = req.headers.origin
  const cors = origin ? { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-expose-headers': 'etag, x-total-count' } : {}
  if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE', 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*', 'access-control-max-age': '600' }); return res.end() }
  const headers = {}
  for (const [k, v] of Object.entries(req.headers)) if (!k.startsWith(':') && !['host', 'connection', 'keep-alive', 'transfer-encoding', 'origin', 'referer'].includes(k)) headers[k] = v
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = chunks.length ? Buffer.concat(chunks) : undefined
  const r = await fetch(API + req.url, { method: req.method, headers, body, redirect: 'manual' })
  const out = {}
  r.headers.forEach((v, k) => { if (!['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length', 'set-cookie'].includes(k)) out[k] = v })
  const cookies = r.headers.getSetCookie?.() ?? []
  if (cookies.length) out['set-cookie'] = cookies
  const buf = Buffer.from(await r.arrayBuffer())
  res.writeHead(r.status, { ...out, ...cors })
  res.end(buf)
}

function handler(req, res) {
  const url = new URL(req.url, 'http://x')
  if (url.pathname.startsWith('/api/')) return proxy(req, res).catch((e) => { res.writeHead(502); res.end(String(e)) })
  let file = path.join(DIR, decodeURIComponent(url.pathname))
  const isAsset = url.pathname.startsWith('/assets/')
  if (!file.startsWith(DIR) || !existsSync(file) || statSync(file).isDirectory()) {
    if (isAsset) { res.writeHead(404); return res.end() }
    file = path.join(DIR, 'index.html')
  }
  if (file.endsWith('index.html') && (HEADS || SHELLS)) {
    const key = keyOf(url.pathname)
    let html = load(file).body.toString()
    if (HEADS?.[key]) html = html.replace('</head>', HEADS[key] + '</head>')
    if (SHELLS?.[key]) html = html.replace('<div id="root"></div>', SHELLS[key] + '<div id="root"></div>')
    const out = zlib.brotliCompressSync(Buffer.from(html))
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'content-encoding': 'br' })
    return res.end(out)
  }
  const { body, br, type } = load(file)
  const useBr = br && /\bbr\b/.test(req.headers['accept-encoding'] ?? '')
  const headers = { 'content-type': type, 'cache-control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache' }
  if (useBr) headers['content-encoding'] = 'br'
  res.writeHead(200, headers)
  res.end(useBr ? br : body)
}

const server = H2
  ? http2.createSecureServer({ key: readFileSync(path.join(import.meta.dirname, 'key.pem')), cert: readFileSync(path.join(import.meta.dirname, 'cert.pem')) }, handler)
  : http.createServer(handler)
server.listen(PORT, () => console.log(`${H2 ? 'h2' : 'http/1.1'} ${DIR} en :${PORT}${SHELL ? ' con carcasa' : ''}`))
import { readdirSync } from 'node:fs'
for (const f of readdirSync(path.join(DIR, 'assets'))) load(path.join(DIR, 'assets', f))
load(path.join(DIR, 'index.html'))
console.log('precomprimido', cache.size)
