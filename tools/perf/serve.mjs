// Servidor del build para medir como en Vercel (T1 de docs/architecture/PLAN-lcp-marketplace.md): HTTP/2 con TLS,
// brotli precalculado, las reescrituras y cabeceras de frontend/vercel.json y un proxy de /api/v1 al backend local.
//
//   npm run serve -- [--dist ../../frontend/dist] [--port 5175] [--api http://localhost:8081]
//
// El build se hace con VITE_API_BASE_URL=https://localhost:5175/api/v1: la API queda en el mismo origen y el proxy
// la pide sin cabecera Origin, así que no hay CORS. El certificado es autofirmado y se genera en out/ la primera vez.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import http2 from 'node:http2'
import path from 'node:path'
import zlib from 'node:zlib'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const DIST = path.resolve(opt('dist', path.join(import.meta.dirname, '../../frontend/dist')))
const PORT = Number(opt('port', '5175'))
const API = opt('api', 'http://localhost:8081').replace(/\/$/, '')
const VERCEL = path.join(import.meta.dirname, '../../frontend/vercel.json')

if (!existsSync(path.join(DIST, 'index.html'))) {
  console.error(`No hay build en ${DIST}: ejecuta npm run build en frontend/.`)
  process.exit(2)
}

// --- Certificado autofirmado para localhost ---
const OUT = path.join(import.meta.dirname, 'out')
const KEY = path.join(OUT, 'localhost-key.pem')
const CERT = path.join(OUT, 'localhost-cert.pem')
function openssl() {
  const candidates = ['openssl', 'C:/Program Files/Git/usr/bin/openssl.exe', 'C:/Program Files/Git/mingw64/bin/openssl.exe']
  for (const bin of candidates) {
    try {
      execFileSync(bin, ['version'], { stdio: 'ignore' })
      return bin
    } catch {}
  }
  console.error('Hace falta openssl para generar el certificado (viene con Git para Windows).')
  process.exit(2)
}
if (!existsSync(KEY) || !existsSync(CERT)) {
  mkdirSync(OUT, { recursive: true })
  execFileSync(openssl(), [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '365',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
    '-keyout', KEY, '-out', CERT,
  ], {
    stdio: ['ignore', 'ignore', 'pipe'],
    // Un OPENSSL_CONF de otra instalación (p. ej. psqlODBC) que apunta a un archivo inexistente hace fallar `req`.
    env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'OPENSSL_CONF')),
  })
}

// --- Reglas de vercel.json ---
/** `source` de Vercel (path-to-regexp con grupos de regex) a RegExp anclada. Cubre `:param` y grupos `(...)`. */
const toRegExp = (source) => new RegExp(`^${source.replace(/:(\w+)(?![^(]*\))/g, '[^/]+')}$`)
const vercel = JSON.parse(readFileSync(VERCEL, 'utf8'))
const REWRITES = (vercel.rewrites ?? []).map((r) => ({ re: toRegExp(r.source), destination: r.destination }))
const HEADERS = (vercel.headers ?? []).map((h) => ({ re: toRegExp(h.source), headers: h.headers }))

/** Cabeceras de todas las reglas que coinciden con la ruta pedida, en orden (la última gana, como en Vercel). */
function headersFor(pathname) {
  const out = {}
  for (const rule of HEADERS) if (rule.re.test(pathname)) for (const { key, value } of rule.headers) out[key.toLowerCase()] = value
  return out
}

// --- Archivos precomprimidos ---
const TYPES = {
  '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
}
const files = new Map()
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) walk(full)
    else {
      const body = readFileSync(full)
      const type = TYPES[path.extname(name)] ?? 'application/octet-stream'
      const br = /text|javascript|json|svg|xml|manifest/.test(type)
        ? zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } })
        : null
      files.set('/' + path.relative(DIST, full).replaceAll('\\', '/'), { body, br, type })
    }
  }
}
walk(DIST)

/**
 * Como Vercel: primero el sistema de archivos (con `index.html` como índice de directorio, así que `/` nunca llega a
 * `rewrites`) y después la primera reescritura que coincide.
 */
function resolve(pathname) {
  if (files.has(pathname)) return pathname
  const index = `${pathname.replace(/\/?$/, '/')}index.html`
  if (files.has(index)) return index
  for (const rule of REWRITES) if (rule.re.test(pathname)) return files.has(rule.destination) ? rule.destination : null
  return null
}

// --- Proxy de la API ---
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length', 'host', 'origin'])
async function proxy(req, res) {
  const headers = {}
  for (const [k, v] of Object.entries(req.headers)) if (!k.startsWith(':') && !HOP.has(k)) headers[k] = v
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const upstream = await fetch(API + req.url, {
    method: req.method,
    headers,
    body: chunks.length ? Buffer.concat(chunks) : undefined,
    redirect: 'manual',
  })
  const out = {}
  upstream.headers.forEach((v, k) => { if (!HOP.has(k) && k !== 'set-cookie') out[k] = v })
  const cookies = upstream.headers.getSetCookie()
  if (cookies.length) out['set-cookie'] = cookies
  res.writeHead(upstream.status, out)
  res.end(Buffer.from(await upstream.arrayBuffer()))
}

function handler(req, res) {
  const { pathname } = new URL(req.url, 'https://localhost')
  if (pathname.startsWith('/api/')) {
    proxy(req, res).catch((error) => {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
      res.end(`Proxy a ${API}: ${error.message}`)
    })
    return
  }
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    decoded = pathname
  }
  const target = resolve(decoded)
  const headers = headersFor(pathname)
  if (!target) {
    res.writeHead(404, { ...headers, 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' })
    res.end('No encontrado')
    return
  }
  const { body, br, type } = files.get(target)
  const useBr = br && /\bbr\b/.test(req.headers['accept-encoding'] ?? '')
  res.writeHead(200, {
    // Sin regla propia (p. ej. una ruta reescrita a index.html), el HTML no se guarda en caché.
    ...(type.startsWith('text/html') ? { 'cache-control': 'no-cache' } : {}),
    ...headers,
    'content-type': type,
    ...(useBr ? { 'content-encoding': 'br' } : {}),
    vary: 'accept-encoding',
  })
  res.end(useBr ? br : body)
}

const server = http2.createSecureServer({ key: readFileSync(KEY), cert: readFileSync(CERT), allowHTTP1: true }, handler)
server.listen(PORT, () => {
  console.log(`https://localhost:${PORT} · h2 · ${files.size} archivos de ${DIST} · API ${API}`)
})
