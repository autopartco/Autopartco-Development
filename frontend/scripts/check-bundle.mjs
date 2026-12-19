// Comprueba la descarga inicial del build (F6): que ninguna app arrastre el código del marketplace a la entrada y que
// el peso no crezca sin darse cuenta. Lee `dist/.vite/initial-load.json`, que escribe el plugin de `vite.config.ts`.
// Uso: npm run build && npm run check:bundle
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const DIST = new URL('../dist/', import.meta.url)

/** Módulos que solo deben llegar con la app del marketplace, nunca en la entrada común. */
const FORBIDDEN = [
  'src/features/marketplace/components/search/search-box',
  'src/features/location/components/location-picker',
  'src/features/location/api/photon-geocoder',
  'src/apps/marketplace/',
  'src/apps/portal/',
  'src/apps/admin/',
  'node_modules/sonner/',
  'node_modules/maplibre-gl/',
]

/** Topes en kB gzip, con margen sobre lo medido al cerrar F6 (entrada 70,4; total 157,3). */
const MAX_ENTRY_KB = 85
const MAX_INITIAL_KB = 175

const report = JSON.parse(readFileSync(new URL('.vite/initial-load.json', DIST), 'utf8'))
const gzipKb = (file) => gzipSync(readFileSync(new URL(file, DIST))).length / 1024
const entryKb = gzipKb(report.entry)
const initialKb = report.files.reduce((sum, file) => sum + gzipKb(file), 0)

const problems = []
for (const pattern of FORBIDDEN) {
  const found = report.modules.filter((id) => id.includes(pattern))
  if (found.length > 0) problems.push(`La descarga inicial incluye ${pattern} (${found.slice(0, 3).join(', ')}).`)
}
if (entryKb > MAX_ENTRY_KB) problems.push(`La entrada pesa ${entryKb.toFixed(1)} kB gzip (máximo ${MAX_ENTRY_KB}).`)
if (initialKb > MAX_INITIAL_KB) problems.push(`La descarga inicial pesa ${initialKb.toFixed(1)} kB gzip (máximo ${MAX_INITIAL_KB}).`)

console.log(`Entrada ${entryKb.toFixed(1)} kB gzip · descarga inicial ${initialKb.toFixed(1)} kB gzip en ${report.files.length} archivos.`)
if (problems.length > 0) {
  console.error(problems.map((problem) => `✗ ${problem}`).join('\n'))
  process.exit(1)
}
console.log('✓ Ninguna app arrastra código del marketplace a la entrada.')
