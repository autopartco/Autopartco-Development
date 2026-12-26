// Recorrido de rendimiento (T5 de PLAN-fundacion-v3). Abre cada ruta del marketplace en Chromium con perfil móvil
// (CPU 4x más lenta, red 4G), hace una interacción de teclado y mide LCP, INP, CLS y TTFB con PerformanceObserver.
// Repite cada ruta y escribe out/informe-<fecha>.md y .json con la mediana y el p75 por ruta.
//
//   npm run perf -- [--base http://localhost:5174] [--runs 3] [--desktop] [--rum] [--fresh] [--gate]
//                   [--only inicio,categorias] [--cookie nombre=valor]
//
// --fresh abre un contexto nuevo (sin caché ni cookies) en cada visita. --gate sale con 1 si una ruta con carcasa
// (inicio, categorias, tiendas, servicios) tiene un LCP p75 > 2500 ms o si en alguna visita su LCP final no lo pintó la
// carcasa del build (#app-shell) sino la app. Las demás se informan pero no cuentan (ADR 0014 §2.2). Con
// https://localhost (npm run serve) se aceptan certificados autofirmados.
//
// --rum fuerza el muestreo de lib/rum.ts (Math.random() = 0) para que cada visita llegue a POST /rum y a
// web_vitals_daily. Solo contra local: nunca lo uses con producción, porque ensucia las métricas reales.
//
// --only limita el recorrido a esas rutas (por nombre). --cookie añade una cookie solo para el dominio de --base, p. ej.
// la `_vercel_jwt` de un preview protegido (nunca en la URL). Contra un host que no es local, las peticiones a
// /events/* se cortan en el navegador: un preview usa la API de producción y no debe dejar visitas falsas.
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
const FRESH = args.includes('--fresh')
const GATE = args.includes('--gate')
const ONLY = opt('only', '').split(',').map((name) => name.trim()).filter(Boolean)
const COOKIE = opt('cookie', '')
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)
if (RUM && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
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
  const perf = { lcp: 0, cls: 0, inp: 0, shifts: [], lcpCount: 0, lcpSize: 0, lcpElement: '', lcpShell: false };
  const describe = (n) => {
    if (!n || !n.tagName) return '';
    let s = n.tagName.toLowerCase();
    if (n.id) s += '#' + n.id;
    const text = (n.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 30);
    return text ? s + ' «' + text + '»' : s;
  };
  window.__perf = perf;
  const on = (type, fn, extra = {}) => {
    try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch {}
  };
  on('largest-contentful-paint', (e) => {
    perf.lcp = e.startTime; perf.lcpCount += 1; perf.lcpSize = e.size; perf.lcpElement = describe(e.element);
    perf.lcpShell = !!(e.element && e.element.closest('#app-shell'));
  });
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
  const ctx = FRESH ? await newContext() : context
  const page = await ctx.newPage()
  if (!DESKTOP) {
    const cdp = await ctx.newCDPSession(page)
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
    return { ...window.__perf, ttfb: nav ? nav.responseStart : 0, protocol: nav ? nav.nextHopProtocol : '' }
  })
  // Cerrar con beforeunload dispara pagehide: lib/rum.ts envía su beacon (con --rum).
  await page.close({ runBeforeUnload: true })
  if (FRESH) await ctx.close()
  return {
    status: response?.status() ?? 0,
    LCP: Math.round(raw.lcp), INP: Math.round(raw.inp), CLS: Number(cls(raw.shifts).toFixed(3)), TTFB: Math.round(raw.ttfb),
    protocol: raw.protocol, lcpCount: raw.lcpCount, lcpSize: raw.lcpSize, lcpElement: raw.lcpElement, lcpShell: raw.lcpShell,
  }
}

async function discover(context, from, selector) {
  const ctx = FRESH ? await newContext() : context
  const page = await ctx.newPage()
  await page.goto(BASE + from, { waitUntil: 'load', timeout: 90_000 })
  const href = await page.locator(selector).first().getAttribute('href', { timeout: 10_000 }).catch(() => null)
  await page.close()
  if (FRESH) await ctx.close()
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
async function newContext() {
  const ctx = await browser.newContext({
    ...(DESKTOP ? { viewport: { width: 1366, height: 768 } } : devices['Pixel 7']),
    ignoreHTTPSErrors: /^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE),
  })
  await ctx.addInitScript(OBSERVERS)
  if (COOKIE) {
    const at = COOKIE.indexOf('=')
    await ctx.addCookies([{ name: COOKIE.slice(0, at), value: COOKIE.slice(at + 1), url: BASE }])
  }
  if (!LOCAL) await ctx.route(/\/api\/v1\/events\//, (route) => route.abort())
  return ctx
}
// Sin --fresh, un solo contexto para todas las visitas (caché y cookies compartidas), como hasta ahora.
const context = FRESH ? null : await newContext()

const results = []
const steps = ONLY.length ? STEPS.filter((step) => ONLY.includes(step.name)) : STEPS
if (ONLY.length && steps.length !== ONLY.length) {
  console.error(`--only: rutas desconocidas. Válidas: ${STEPS.map((step) => step.name).join(', ')}.`)
  process.exit(2)
}
for (const step of steps) {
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
  // Elemento y tamaño del LCP de la visita más frecuente; número de LCP, el peor de las visitas.
  const counts = new Map()
  for (const r of runs) if (r.lcpElement) counts.set(r.lcpElement, (counts.get(r.lcpElement) ?? 0) + 1)
  const lcpElement = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  const lcp = {
    element: lcpElement,
    size: runs.find((r) => r.lcpElement === lcpElement)?.lcpSize ?? 0,
    maxCount: Math.max(0, ...runs.map((r) => r.lcpCount)),
    // Visitas cuyo LCP final lo pintó la carcasa del build (`#app-shell`), no la app.
    fromShell: runs.filter((r) => r.lcpShell).length,
  }
  const protocol = runs[0]?.protocol ?? ''
  results.push({ name: step.name, path: target, runs, summary, lcp, protocol })
  console.log(`- ${step.name} ${target}: ` + METRICS.map((m) => `${m} ${summary[m].p75 ?? '—'}`).join(' · ') +
    ` · ${protocol} · LCP ${lcp.element || '—'} (${lcp.size}, ${lcp.maxCount}×, carcasa ${lcp.fromShell}/${runs.length})`)
}
await browser.close()

const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)
const outDir = path.join(import.meta.dirname, 'out')
mkdirSync(outDir, { recursive: true })
const meta = {
  base: BASE, runs: RUNS, profile: DESKTOP ? 'escritorio' : 'móvil (Pixel 7, CPU 4x, 4G)', rum: RUM, fresh: FRESH,
  protocol: [...new Set(results.map((r) => r.protocol).filter(Boolean))].join(', '), date: new Date().toISOString(),
}
writeFileSync(path.join(outDir, `informe-${stamp}.json`), JSON.stringify({ meta, results }, null, 2))

const fmt = (m, v) => (v === undefined ? '—' : `${v}${m === 'CLS' ? '' : ' ms'}${v > GOOD[m] ? ' ⚠' : ''}`)
const lines = [
  `# Informe de rendimiento — ${meta.date.slice(0, 10)}`,
  '',
  `Base: \`${BASE}\` (${meta.protocol || '—'}) · perfil: ${meta.profile} · ${RUNS} visitas por ruta` +
    `${FRESH ? ' en frío' : ''} · p75 (⚠ = peor que «bueno» de Web Vitals).`,
  '',
  '| Ruta | URL | LCP | INP | CLS | TTFB | Elemento LCP | Tamaño | Nº LCP | De la carcasa |',
  '|---|---|---|---|---|---|---|---|---|---|',
  ...results.map((r) => `| ${r.name} | ${r.path ? `\`${r.path}\`` : 'omitida'} | ` + METRICS.map((m) => fmt(m, r.summary?.[m].p75)).join(' | ') +
    ` | ${r.lcp?.element ? `\`${r.lcp.element.replaceAll('|', '\\|')}\`` : '—'} | ${r.lcp?.size ?? '—'} | ${r.lcp?.maxCount ?? '—'} | ${r.lcp ? `${r.lcp.fromShell}/${r.runs.length}` : '—'} |`),
  '',
  'INP sale de una sola interacción (Tab), así que mide la respuesta del teclado, no la de un clic real.',
]
const report = path.join(outDir, `informe-${stamp}.md`)
writeFileSync(report, lines.join('\n') + '\n')
console.log(`Informe: ${report}`)

if (GATE) {
  // Solo las rutas con carcasa generada en el build (ADR 0014 §2.2): las de datos y carrito se informan pero no cuentan.
  const GATED = new Set(['inicio', 'categorias', 'tiendas', 'servicios'])
  const failures = results
    .filter((r) => GATED.has(r.name))
    .flatMap((r) => {
      if (!r.summary) return [`${r.name}: sin medir`]
      const out = []
      if (!(r.summary.LCP.p75 <= GOOD.LCP)) out.push(`${r.name}: LCP p75 ${r.summary.LCP.p75 ?? '—'} ms > ${GOOD.LCP}`)
      const fromApp = r.runs.length - r.lcp.fromShell
      if (fromApp > 0) out.push(`${r.name}: en ${fromApp} de ${r.runs.length} visitas el LCP final lo pintó la app, no la carcasa`)
      return out
    })
  // Con --only, el gate exige igualmente las cuatro rutas.
  for (const name of GATED) if (!results.some((r) => r.name === name)) failures.push(`${name}: no se midió (--only)`)
  if (failures.length > 0) {
    console.error('Gate de LCP:\n' + failures.map((f) => `✗ ${f}`).join('\n'))
    process.exit(1)
  }
  console.log('Gate de LCP: ✓')
}
