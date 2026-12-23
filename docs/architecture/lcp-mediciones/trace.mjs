// Traza en frío (contexto nuevo por visita) con el perfil de tools/perf: LCP, elemento LCP, FCP, cascada de JS y API.
// node trace.mjs --base http://localhost:5177 --runs 3 --out res.json [--paths /,/carrito] [--block-refresh]
import { writeFileSync } from 'node:fs'
import { chromium, devices } from 'file:///C:/Development/Autopartco-dev/tools/perf/node_modules/playwright/index.mjs'

const args = process.argv.slice(2)
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d }
const BASE = opt('base', 'http://localhost:5177')
const RUNS = Number(opt('runs', '3'))
const OUT = opt('out', 'res.json')
const CPU = Number(opt('cpu', '4'))
const PATHS = (opt('paths', '/,/buscar?q=pastillas%20de%20freno,/categorias,/tiendas,/servicios,/carrito')).split(',')

const INIT = `(() => {
  const p = { lcp: [], fcp: 0, root: 0, longtasks: 0 };
  window.__t = p;
  const d = (el) => el ? (el.tagName + (el.id ? '#' + el.id : '') + '.' + String(el.className).slice(0, 60) + ' «' + (el.innerText || el.currentSrc || '').slice(0, 50).replace(/\\s+/g, ' ') + '»') : null;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => p.lcp.push({ t: Math.round(e.startTime), size: e.size, el: d(e.element), url: e.url || null }))).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.name === 'first-contentful-paint') p.fcp = Math.round(e.startTime) })).observe({ type: 'paint', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { p.longtasks += e.duration })).observe({ type: 'longtask', buffered: true });
  new MutationObserver((m, o) => { const r = document.getElementById('root'); if (r && r.querySelector('header')) { p.root = Math.round(performance.now()); o.disconnect() } }).observe(document, { childList: true, subtree: true });
})();`

const browser = await chromium.launch(args.includes('--h2') ? { args: ['--ignore-certificate-errors'] } : {})
const results = []
for (const p of PATHS) {
  for (let i = 0; i < RUNS; i++) {
    const context = await browser.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true })
    await context.addInitScript(INIT)
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 })
    const protos = new Set()
    cdp.on('Network.responseReceived', (e) => { if (e.response.protocol) protos.add(e.response.protocol) })
    await page.goto(BASE + p, { waitUntil: 'load', timeout: 90000 })
    await page.waitForFunction(() => window.__t.lcp.length > 0, null, { timeout: 25000 }).catch(() => {})
    await page.waitForTimeout(4000)
    const r = await page.evaluate(() => {
      const res = performance.getEntriesByType('resource')
      const nav = performance.getEntriesByType('navigation')[0]
      const js = res.filter((e) => e.name.endsWith('.js'))
      const css = res.filter((e) => e.name.endsWith('.css'))
      const api = res.filter((e) => e.name.includes('/api/')).map((e) => ({ n: e.name.replace(/^.*\/api\/v1/, '').slice(0, 70), s: Math.round(e.startTime), e: Math.round(e.responseEnd) }))
      const bySize = js.map((e) => ({ n: e.name.split('/').pop(), s: Math.round(e.startTime), e: Math.round(e.responseEnd), kb: Math.round(e.transferSize / 102.4) / 10 }))
      const metrics = performance.getEntriesByType('measure')
      return {
        ...window.__t, ttfb: Math.round(nav.responseStart), htmlEnd: Math.round(nav.responseEnd),
        jsCount: js.length, jsKB: Math.round(js.reduce((a, e) => a + e.transferSize, 0) / 1024), jsLastEnd: Math.round(Math.max(0, ...js.map((e) => e.responseEnd))),
        cssEnd: Math.round(Math.max(0, ...css.map((e) => e.responseEnd))), api, js: bySize,
      }
    })
    const m = await cdp.send('Performance.getMetrics').catch(() => ({ metrics: [] }))
    r.protocols = [...protos]
    r.path = p
    r.lcpFinal = r.lcp.at(-1)?.t ?? 0
    results.push(r)
    console.log(`${p} #${i}: LCP ${r.lcpFinal} FCP ${r.fcp} root ${r.root} JS ${r.jsCount}/${r.jsKB}kB fin ${r.jsLastEnd} long ${Math.round(r.longtasks)} [${r.protocols}] el ${r.lcp.at(-1)?.el}`)
    await context.close()
  }
}
await browser.close()
writeFileSync(OUT, JSON.stringify(results, null, 1))
