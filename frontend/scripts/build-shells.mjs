// Escribe las carcasas del build (ADR 0014 §2.1): `dist/_shell/<nombre>.html` = `dist/index.html` con el marcado de la
// vista (`src/shell/render.tsx`, ya compilado en `dist-ssr/`) en `<div id="app-shell" data-shell="…">`, justo antes de
// `<div id="root"></div>`, y el título de la ruta. Mismas etiquetas <script> y <link> que index.html; ningún script en
// línea (la CSP es `script-src 'self'`). Al terminar borra `dist-ssr/`.
// Uso (lo encadena `npm run build`): vite build && vite build --ssr src/shell/render.tsx --outDir dist-ssr && node scripts/build-shells.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = new URL('../', import.meta.url)
const DIST = new URL('dist/', ROOT)
const SSR = new URL('dist-ssr/', ROOT)
const ROOT_DIV = '<div id="root"></div>'

const escapeHtml = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

/** Scripts en línea: cualquier <script> sin `src`. */
const inlineScripts = (html) => [...html.matchAll(/<script\b([^>]*)>/gi)].filter(([, attrs]) => !/\bsrc\s*=/i.test(attrs))

try {
  const template = readFileSync(new URL('index.html', DIST), 'utf8')
  if (template.split(ROOT_DIV).length !== 2) throw new Error(`dist/index.html debe contener ${ROOT_DIV} una sola vez.`)
  if (!/<title>[^<]*<\/title>/.test(template)) throw new Error('dist/index.html no tiene <title>.')

  const { renderShells } = await import(pathToFileURL(fileURLToPath(new URL('render.js', SSR))).href)
  const outDir = new URL('_shell/', DIST)
  mkdirSync(outDir, { recursive: true })

  for (const shell of renderShells()) {
    if (shell.html.includes('<script')) throw new Error(`La vista ${shell.name} genera <script>: las carcasas son solo marcado.`)
    const page = template
      // Reemplazo con función: el marcado no se interpreta como patrón de `replace` (`$&`, `$1`…).
      .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(shell.title)}</title>`)
      .replace(ROOT_DIV, () => `<div id="app-shell" data-shell="${shell.name}">${shell.html}</div>${ROOT_DIV}`)
    if (inlineScripts(page).length > 0) throw new Error(`_shell/${shell.name}.html tiene scripts en línea.`)
    writeFileSync(new URL(`${shell.name}.html`, outDir), page)
    console.log(`_shell/${shell.name}.html (${shell.path}) · ${(Buffer.byteLength(page) / 1024).toFixed(1)} kB`)
  }
} finally {
  rmSync(SSR, { recursive: true, force: true })
}
