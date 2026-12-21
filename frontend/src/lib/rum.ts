import { API_BASE_URL, DATA_SOURCE } from './api'

/**
 * RUM: Web Vitals de una de cada diez visitas (`POST /rum`), para medir lo que vive el cliente real. Envía la
 * plantilla de ruta de la página de entrada (`/producto/:id`, nunca la URL ni la consulta), el tipo de dispositivo y
 * LCP, INP, CLS y TTFB, una sola vez al ocultarse o cerrarse la pestaña, con `sendBeacon` y `text/plain` (sin preflight
 * CORS, que no termina durante el cierre). Sin dependencias ni datos personales; con datos simulados o un navegador sin
 * `PerformanceObserver` no hace nada.
 *
 * Límites conocidos: INP y CLS cubren toda la visita aunque la plantilla sea la de la página de entrada, y el INP
 * descarta una interacción por cada 50 contando solo las de 40 ms o más, así que en visitas largas queda algo alto.
 */
export const RUM_SAMPLE_RATE = 0.1

type Metrics = { LCP?: number; INP?: number; CLS?: number; TTFB?: number }
type RouteMatch = { route: { path?: string } }
type RouterLike = {
  state: { initialized: boolean; navigation: { state: string }; matches: RouteMatch[] }
  subscribe: (listener: (state: RouterLike['state']) => void) => () => void
}

/** Lo que acepta `POST /rum`: cada segmento es `:param` o un literal de minúsculas y guiones, sin dígitos. */
const TEMPLATE = /^(\/|(\/(:[A-Za-z][A-Za-z0-9]{0,30}|[a-z][a-z-]{0,40})){1,8})$/

/** Plantilla de ruta a partir de las coincidencias del router; vacío si no cabe en el formato que acepta el servidor. */
export function routeTemplate(matches: RouteMatch[]): string {
  const joined = matches
    .map((match) => match.route.path)
    .filter((path): path is string => Boolean(path))
    .join('/')
  const clean = `/${joined}`.replace(/\/+/g, '/').replace(/\*$/, ':resto')
  const route = clean.length > 1 ? clean.replace(/\/$/, '') : clean
  return TEMPLATE.test(route) ? route : ''
}

export function deviceOf(width: number): 'mobile' | 'tablet' | 'desktop' {
  if (width < 768) return 'mobile'
  if (width < 1024) return 'tablet'
  return 'desktop'
}

/** CLS de Web Vitals: la mayor ventana de cambios (huecos < 1 s, ventana ≤ 5 s), sin los que siguen a una entrada. */
export function cumulativeLayoutShift(shifts: { startTime: number; value: number; hadRecentInput: boolean }[]): number {
  let worst = 0
  let current = 0
  let windowStart = 0
  let last = 0
  for (const shift of shifts) {
    if (shift.hadRecentInput) continue
    if (current > 0 && shift.startTime - last < 1000 && shift.startTime - windowStart < 5000) {
      current += shift.value
    } else {
      current = shift.value
      windowStart = shift.startTime
    }
    last = shift.startTime
    worst = Math.max(worst, current)
  }
  return worst
}

function observe(type: string, onEntries: (entries: PerformanceEntry[]) => void, extra: object = {}): void {
  try {
    new PerformanceObserver((list) => onEntries(list.getEntries())).observe({ type, buffered: true, ...extra })
  } catch {
    // Tipo no soportado por este navegador: esa métrica no se envía.
  }
}

export function startRum(router: RouterLike, random: () => number = Math.random): void {
  if (DATA_SOURCE !== 'http' || typeof PerformanceObserver === 'undefined' || random() >= RUM_SAMPLE_RATE) return

  const metrics: Metrics = {}
  const shifts: { startTime: number; value: number; hadRecentInput: boolean }[] = []
  const interactions = new Map<number, number>()
  let route = ''

  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  if (navigation && navigation.responseStart > 0) metrics.TTFB = Math.round(navigation.responseStart)

  observe('largest-contentful-paint', (entries) => {
    const last = entries.at(-1)
    if (last) metrics.LCP = Math.round(last.startTime)
  })
  observe('layout-shift', (entries) => {
    for (const entry of entries as unknown as { startTime: number; value: number; hadRecentInput: boolean }[]) {
      shifts.push({ startTime: entry.startTime, value: entry.value, hadRecentInput: entry.hadRecentInput })
    }
  })
  observe(
    'event',
    (entries) => {
      for (const entry of entries as unknown as { interactionId?: number; duration: number }[]) {
        if (!entry.interactionId) continue
        interactions.set(entry.interactionId, Math.max(interactions.get(entry.interactionId) ?? 0, entry.duration))
      }
    },
    { durationThreshold: 40 },
  )

  // La plantilla es la de la página de entrada: LCP y TTFB son de esa carga.
  let captured = false
  let unsubscribe = () => {}
  const capture = (state: RouterLike['state']) => {
    if (captured || !state.initialized || state.navigation.state !== 'idle') return
    captured = true
    route = routeTemplate(state.matches)
    unsubscribe()
  }
  unsubscribe = router.subscribe(capture)
  capture(router.state)
  const measuresShifts = PerformanceObserver.supportedEntryTypes?.includes('layout-shift') ?? false

  let sent = false
  const send = () => {
    if (sent || !route) return
    sent = true
    // Sin cambios de diseño el CLS es 0 y también cuenta: omitirlo inflaría el p75.
    if (measuresShifts) metrics.CLS = Number(cumulativeLayoutShift(shifts).toFixed(4))
    if (interactions.size > 0) {
      // INP aproximado: la peor interacción, descartando una por cada 50 (p98 de Web Vitals).
      const sorted = [...interactions.values()].sort((a, b) => b - a)
      metrics.INP = Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length / 50))])
    }
    const body = JSON.stringify({ route, device: deviceOf(window.innerWidth), metrics })
    try {
      navigator.sendBeacon(`${API_BASE_URL}/rum`, new Blob([body], { type: 'text/plain' }))
    } catch {
      // La medición nunca debe romper la página.
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') send()
  })
  // Safari no siempre avisa el cambio de visibilidad al cerrar.
  window.addEventListener('pagehide', send)
}
