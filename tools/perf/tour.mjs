// Recorrido de rendimiento (T5 de PLAN-fundacion-v3). Abre cada ruta del marketplace en Chromium con perfil móvil
// (CPU 4x más lenta, red 4G), hace una interacción de teclado y mide LCP, INP, CLS y TTFB con PerformanceObserver.
// Repite cada ruta y escribe out/informe-<fecha>.md y .json con la mediana y el p75 por ruta.
//
//   npm run perf -- [--base http://localhost:5174] [--runs 3] [--desktop] [--rum]
//
// --rum fuerza el muestreo de lib/rum.ts (Math.random() = 0) para que cada visita llegue a POST /rum y a
// web_vitals_daily. Solo contra local: nunca lo uses con producción, porque ensucia las métricas reales.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, devices } from 'playwright'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const BASE = opt('base', 'http://localhost:5174').replace(/\/$/, '')
const RUNS = Math.max(1, Number(opt('runs', '3')))
const DESKTOP = args.includes('--desktop')
const RUM = args.includes('--rum')
if (RUM && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error('--rum solo se permite contra localhost.')
  process.exit(2)
}

/** Rutas fijas y rutas que se descubren en la página anterior (el primer enlace que coincide). */
const STEPS = [
  { name: 'inicio', path: '/' },
  { name: 'buscar', path: '/buscar?q=pastillas%20de%20freno' },
  { name: 'producto', from: '/buscar?q=pastillas%20de%20freno', link: 'a[href^="/producto/"]' },
  { name: 'categorias', path: '/categorias' },
  { name: 'categoria', from: '/categorias', link: 'a[href^="/categoria/"]' },
  { name: 'tiendas', path: '/tiendas' },
  { name: 'tienda', from: '/tiendas', link: 'a[href^="/tiendas/"]' },
  { name: 'servicios', path: '/servicios' },
  { name: 'carrito', path: '/carrito' },
]

// Se inyecta antes de que cargue la página: acumula las métricas en window.__perf.
const OBSERVERS = `(() => {
  const perf = { lcp: 0, cls: 0, inp: 0, shifts: [] };
  window.__perf = perf;
  const on = (type, fn, extra = {}) => {
    try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch {}
  };
  on('largest-contentful-paint', (e) => { perf.lcp = e.startTime; });
  on('layout-shift', (e) => { if (!e.hadRecentInput) perf.shifts.push([e.startTime, e.value]); });
  on('event', (e) => { if (e.interactionId) perf.inp = Math.max(perf.inp, e.duration); }, { durationThreshold: 16 });
  ${RUM ? 'Math.random = () => 0;' : ''}
})();`

/** CLS de Web Vitals: la peor ventana (huecos < 1 s, ventana ≤ 5 s). Igual que cumulativeLayoutShift de lib/rum.ts. */
function cls(shifts) {
  let worst = 0, current = 0, start = 0, last = 0
  for (const [t, v] of shifts) {
    if (current > 0 && t - last < 1000 && t - start < 5000) current += v
    else { current = v; start = t }
    last = t
    worst = Math.max(worst, current)
  }
  return worst
}

async function measure(context, url) {
  const page = await context.newPage()
  if (!DESKTOP) {
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8,
    })
  }
  const response = await page.goto(url, { waitUntil: 'load', timeout: 90_000 })
  // Sin networkidle: pestañas con sondeo o mapas nunca quedan en reposo. Se espera el primer LCP (con CPU lenta el
  // contenido llega tras los datos de la API) y luego un margen para el definitivo: el LCP deja de medirse al
  // primer input, así que el Tab va después.
  await page.waitForFunction(() => window.__perf.lcp > 0, null, { timeout: 20_000 }).catch(() => {})
  await page.waitForTimeout(3000)
  // Una interacción real para que haya INP: Tab mueve el foco sin navegar.
  await page.keyboard.press('Tab')
  await page.waitForTimeout(1500)
  const raw = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0]
    return { ...window.__perf, ttfb: nav ? nav.responseStart : 0 }
  })
  // Cerrar con beforeunload dispara pagehide: lib/rum.ts envía su beacon (con --rum).
  await page.close({ runBeforeUnload: true })
  return {
    status: response?.status() ?? 0,
    LCP: Math.round(raw.lcp), INP: Math.round(raw.inp), CLS: Number(cls(raw.shifts).toFixed(3)), TTFB: Math.round(raw.ttfb),
  }
}

async function discover(context, from, selector) {
  const page = await context.newPage()
  await page.goto(BASE + from, { waitUntil: 'load', timeout: 90_000 })
  const href = await page.locator(selector).first().getAttribute('href', { timeout: 10_000 }).catch(() => null)
  await page.close()
  return href
}

const quantile = (values, q) => {
  if (values.length === 0) return undefined
  const s = [...values].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]
}
const METRICS = ['LCP', 'INP', 'CLS', 'TTFB']
// Umbrales «bueno» de Web Vitals (p75).
const GOOD = { LCP: 2500, INP: 200, CLS: 0.1, TTFB: 800 }

const browser = await chromium.launch()
const context = await browser.newContext(DESKTOP ? { viewport: { width: 1366, height: 768 } } : { ...devices['Pixel 7'] })
await context.addInitScript(OBSERVERS)

const results = []
for (const step of STEPS) {
  const target = step.path ?? (await discover(context, step.from, step.link))
  if (!target) {
    console.warn(`- ${step.name}: no se encontró ningún enlace ${step.link} en ${step.from}; se omite.`)
    results.push({ name: step.name, path: null, runs: [] })
    continue
  }
  const runs = []
  for (let i = 0; i < RUNS; i++) runs.push(await measure(context, BASE + target))
  // Un LCP de 0 es una visita sin LCP medido (no llegó antes del Tab): no cuenta.
  const values = (m) => runs.map((r) => r[m]).filter((v) => m !== 'LCP' || v > 0)
  const summary = Object.fromEntries(METRICS.map((m) => [m, { p50: quantile(values(m), 0.5), p75: quantile(values(m), 0.75) }]))
  results.push({ name: step.name, path: target, runs, summary })
  console.log(`- ${step.name} ${target}: ` + METRICS.map((m) => `${m} ${summary[m].p75 ?? '—'}`).join(' · '))
}
await browser.close()

const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)
const outDir = path.join(import.meta.dirname, 'out')
mkdirSync(outDir, { recursive: true })
const meta = { base: BASE, runs: RUNS, profile: DESKTOP ? 'escritorio' : 'móvil (Pixel 7, CPU 4x, 4G)', rum: RUM, date: new Date().toISOString() }
writeFileSync(path.join(outDir, `informe-${stamp}.json`), JSON.stringify({ meta, results }, null, 2))

const fmt = (m, v) => (v === undefined ? '—' : `${v}${m === 'CLS' ? '' : ' ms'}${v > GOOD[m] ? ' ⚠' : ''}`)
const lines = [
  `# Informe de rendimiento — ${meta.date.slice(0, 10)}`,
  '',
  `Base: \`${BASE}\` · perfil: ${meta.profile} · ${RUNS} visitas por ruta · p75 (⚠ = peor que «bueno» de Web Vitals).`,
  '',
  '| Ruta | URL | LCP | INP | CLS | TTFB |',
  '|---|---|---|---|---|---|',
  ...results.map((r) => `| ${r.name} | ${r.path ? `\`${r.path}\`` : 'omitida'} | ` + METRICS.map((m) => fmt(m, r.summary?.[m].p75)).join(' | ') + ' |'),
  '',
  'INP sale de una sola interacción (Tab), así que mide la respuesta del teclado, no la de un clic real.',
]
const report = path.join(outDir, `informe-${stamp}.md`)
writeFileSync(report, lines.join('\n') + '\n')
console.log(`Informe: ${report}`)
