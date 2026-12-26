// Escribe las carcasas del build (ADR 0014 §2.1): `dist/_shell/<nombre>.html` = `dist/index.html` con el marcado de la
// vista (`src/shell/render.tsx`, ya compilado en `dist-ssr/`) en `<div id="app-shell" data-shell="…">`, justo antes de
// `<div id="root"></div>`, y el título de la ruta. Mismas etiquetas <script> y <link> que index.html; ningún script en
// línea (la CSP es `script-src 'self'`). Al terminar borra `dist-ssr/`.
//
// `/` no admite reescritura en Vercel: el sistema de archivos va antes que `rewrites`, así que `/` siempre sirve
// `index.html`. Por eso la carcasa de inicio se escribe también como `dist/index.html`, y el documento sin carcasa (el
// de todas las demás rutas) pasa a `dist/_shell/app.html`, que es el destino del comodín de `vercel.json`.
// Uso (lo encadena `npm run build`): vite build && vite build --ssr src/shell/render.tsx --outDir dist-ssr && node scripts/build-shells.mjs
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = new URL('../', import.meta.url)
const DIST = new URL('dist/', ROOT)
const SSR = new URL('dist-ssr/', ROOT)
const ROOT_DIV = '<div id="root"></div>'

const escapeHtml = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

/**
 * Pesos de IBM Plex Sans del texto sobre el pliegue (títulos 600/700, introducciones 400). La carcasa pinta antes de que
 * el CSS pida las fuentes: sin precarga, la primera pintura usa la fuente de reserva, su texto ocupa algo menos y el
 * mismo texto pintado después por la app con la fuente real cuenta como un LCP nuevo (ADR 0014 §2.1).
 */
const PRELOAD_FONTS = [/^ibm-plex-sans-latin-400-normal-.*\.woff2$/, /^ibm-plex-sans-latin-600-normal-.*\.woff2$/, /^ibm-plex-sans-latin-700-normal-.*\.woff2$/]

/**
 * Precarga de esos pesos y, al final del `<head>`, sus mismas `@font-face` del CSS del build con `font-display: block`.
 * Con `swap`, si el arranque de la app ocupa el hilo principal, la carcasa pinta con la fuente de reserva aunque el
 * archivo ya haya llegado. Con `block`, el texto espera a la fuente (están precargadas; como mucho 3 s) y se pinta una
 * sola vez con su tamaño final. Las reglas salen del CSS generado, así que siguen las rutas y `unicode-range` de él.
 */
function fontHead() {
  const assets = readdirSync(new URL('assets/', DIST))
  const css = assets.filter((name) => name.endsWith('.css')).map((name) => readFileSync(new URL(`assets/${name}`, DIST), 'utf8')).join('\n')
  const preloads = []
  const faces = []
  for (const pattern of PRELOAD_FONTS) {
    const file = assets.find((name) => pattern.test(name))
    if (!file) throw new Error(`No se encontró la fuente ${pattern} en dist/assets.`)
    const face = css.match(/@font-face\s*\{[^}]*\}/g)?.find((rule) => rule.includes(`/assets/${file}`))
    if (!face || !/font-display:\s*swap/.test(face)) throw new Error(`No se encontró la @font-face de ${file} con font-display: swap.`)
    preloads.push(`<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/${file}">`)
    faces.push(face.replace(/font-display:\s*swap/, 'font-display:block'))
  }
  return { preloads: preloads.join(''), style: `<style>${faces.join('')}</style>` }
}

/** Scripts en línea: cualquier <script> sin `src`. */
const inlineScripts = (html) => [...html.matchAll(/<script\b([^>]*)>/gi)].filter(([, attrs]) => !/\bsrc\s*=/i.test(attrs))

try {
  const outDir = new URL('_shell/', DIST)
  const app = new URL('app.html', outDir)
  // Si ya se ejecutó sobre este build, index.html es la carcasa de inicio: la plantilla es app.html.
  const current = readFileSync(new URL('index.html', DIST), 'utf8')
  const template = current.includes('id="app-shell"') ? readFileSync(app, 'utf8') : current
  if (template.split(ROOT_DIV).length !== 2) throw new Error(`dist/index.html debe contener ${ROOT_DIV} una sola vez.`)
  if (!/<title>[^<]*<\/title>/.test(template)) throw new Error('dist/index.html no tiene <title>.')

  const { renderShells } = await import(pathToFileURL(fileURLToPath(new URL('render.js', SSR))).href)
  mkdirSync(outDir, { recursive: true })
  const { preloads, style } = fontHead()
  writeFileSync(app, template)
  console.log('_shell/app.html (resto de rutas, sin carcasa)')

  for (const shell of renderShells()) {
    if (shell.html.includes('<script')) throw new Error(`La vista ${shell.name} genera <script>: las carcasas son solo marcado.`)
    const page = template
      // Reemplazo con función: el marcado no se interpreta como patrón de `replace` (`$&`, `$1`…).
      .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(shell.title)}</title>${preloads}`)
      .replace('</head>', () => `${style}</head>`)
      .replace(ROOT_DIV, () => `<div id="app-shell" data-shell="${shell.name}">${shell.html}</div>${ROOT_DIV}`)
    if (inlineScripts(page).length > 0) throw new Error(`_shell/${shell.name}.html tiene scripts en línea.`)
    writeFileSync(new URL(`${shell.name}.html`, outDir), page)
    console.log(`_shell/${shell.name}.html (${shell.path}) · ${(Buffer.byteLength(page) / 1024).toFixed(1)} kB`)
    if (shell.path === '/') {
      writeFileSync(new URL('index.html', DIST), page)
      console.log('index.html = carcasa de inicio')
    }
  }
} finally {
  rmSync(SSR, { recursive: true, force: true })
}
