import { storeProductsPath } from '@/features/marketplace/lib/paths'
import { trackAdClick } from '@/features/marketplace/lib/ad-events'
import type { MapArea, MapBranch } from '../../api/types'
import { formatKm } from '../../lib/geo'

export type MapLibreModule = typeof import('maplibre-gl')
export type MapInstance = import('maplibre-gl').Map
export type MarkerInstance = import('maplibre-gl').Marker

export const MAP_LOCALE = {
  'CooperativeGesturesHandler.WindowsHelpText': 'Usa Ctrl + rueda para acercar el mapa',
  'CooperativeGesturesHandler.MacHelpText': 'Usa ⌘ + rueda para acercar el mapa',
  'CooperativeGesturesHandler.MobileHelpText': 'Usa dos dedos para mover el mapa',
  'NavigationControl.ZoomIn': 'Acercar',
  'NavigationControl.ZoomOut': 'Alejar',
  'AttributionControl.ToggleAttribution': 'Ver atribución',
}

export const GRAPHITE = '#202326'
export const RED = 'var(--ap-red, #c9272c)'
export const ROW_PLACEHOLDERS = [0, 1, 2, 3]
/** Radio (px) de agrupación de sedes cercanas en pantalla. */
export const CLUSTER_RADIUS_PX = 40
/** Desplazamiento (px) de un marcador normal que caería debajo de un recomendado, para que ambos se vean. */
export const OVERLAP_SHIFT_PX = 30
/** Sedes de la lista de respaldo (sin mapa) antes de remitir al directorio. */
export const FALLBACK_LIST_MAX = 12
/** Con ubicación exacta, el encuadre inicial cubre las sedes más cercanas, no todas. */
export const EXACT_FIT_NEAREST = 20
/** Tiempo que el mapa debe verse antes de contar la impresión de los recomendados. */
export const IMPRESSION_VISIBLE_MS = 1000

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function toBounds(area: MapArea): [[number, number], [number, number]] {
  const { south, west, north, east } = area.bounds
  return [
    [west, south],
    [east, north],
  ]
}

export function markerButton(label: string): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute('aria-label', label)
  button.style.cssText =
    'display:flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;border:0;background:transparent;cursor:pointer;'
  return button
}

export const SVG_NS = 'http://www.w3.org/2000/svg'
/** Trazo de la estrella de Lucide (`star`). */
export const STAR_PATH =
  'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z'

export function createStar(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', '14')
  svg.setAttribute('height', '14')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', '#fff')
  svg.setAttribute('stroke', '#fff')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(SVG_NS, 'path')
  path.setAttribute('d', STAR_PATH)
  svg.append(path)
  return svg
}

/**
 * Marcador de sede: botón de 44 px de objetivo táctil. Sede normal: punto grafito de 20 px. Recomendada: disco
 * de 28 px con estrella (la forma la distingue, no solo el color). Abre el popup de la sede.
 */
export function createBranchElement(branch: MapBranch): HTMLButtonElement {
  const label = branch.recommended
    ? `${branch.storeName}, ${branch.branchName}. Recomendado, patrocinado`
    : `${branch.storeName}, ${branch.branchName}`
  const button = markerButton(label)
  button.setAttribute('aria-expanded', 'false')
  const disc = document.createElement('span')
  disc.setAttribute('aria-hidden', 'true')
  const size = branch.recommended ? 28 : 20
  disc.style.cssText = `display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;box-sizing:border-box;border-radius:9999px;background:${GRAPHITE};border:2px solid #fff;transition:box-shadow 150ms,background-color 150ms;`
  if (branch.recommended) disc.append(createStar())
  button.append(disc)
  return button
}

/**
 * Grupo de sedes cercanas: círculo con el número; al tocarlo, el mapa se acerca. Los grupos de recomendados son
 * grafito con estrella y número; los demás, blancos con borde grafito.
 */
export function createClusterElement(count: number, recommended: boolean): HTMLButtonElement {
  const button = markerButton(
    recommended
      ? `${count} sedes recomendadas (patrocinadas) agrupadas. Acercar el mapa`
      : `${count} almacenes agrupados. Acercar el mapa`,
  )
  const disc = document.createElement('span')
  disc.setAttribute('aria-hidden', 'true')
  const size = count >= 100 ? 40 : count >= 10 ? 34 : 30
  const colors = recommended ? `background:${GRAPHITE};border:2px solid #fff;color:#fff;` : `background:#fff;border:2px solid ${GRAPHITE};color:${GRAPHITE};`
  disc.style.cssText = `display:flex;align-items:center;justify-content:center;gap:2px;min-width:${size}px;height:${size}px;padding:0 6px;box-sizing:border-box;border-radius:9999px;${colors}font:600 13px/1 var(--font-sans);font-variant-numeric:tabular-nums;`
  if (recommended) {
    const star = createStar()
    star.setAttribute('width', '11')
    star.setAttribute('height', '11')
    disc.append(star)
  }
  disc.append(String(count))
  button.append(disc)
  return button
}

export function textElement(tag: 'p' | 'a', className: string, text: string): HTMLElement {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  return element
}

/** Contenido del popup: etiqueta de patrocinio (recomendados), tienda, zona, distancia y acceso a sus repuestos. */
export function createPopupContent(branch: MapBranch, areaLabel: string, onOpen: (path: string) => void): HTMLElement {
  const path = storeProductsPath(branch.storeId)
  const box = document.createElement('div')
  box.className = 'flex flex-col gap-1'
  if (branch.recommended) {
    box.append(textElement('p', 'text-xs font-semibold text-ap-muted', `Patrocinado · Recomendado en ${areaLabel}`))
  }
  box.append(
    textElement('p', 'text-sm font-semibold text-ap-ink', branch.storeName),
    textElement('p', 'text-sm text-ap-muted', [branch.area ?? branch.branchName, branch.city].filter(Boolean).join(', ')),
  )
  if (branch.distanceKm !== undefined) {
    box.append(textElement('p', 'ap-ref text-sm text-ap-ink', `a ${formatKm(branch.distanceKm)} en línea recta`))
  }
  const link = textElement('a', 'inline-flex min-h-11 w-fit items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline', 'Ver repuestos') as HTMLAnchorElement
  link.href = path
  link.addEventListener('click', (event) => {
    if (branch.adImpressionToken) trackAdClick(branch.adImpressionToken)
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    onOpen(path)
  })
  box.append(link)
  return box
}

/** Punto rojo con halo y borde blanco; decorativo, la leyenda lo describe. */
export function createUserElement(): HTMLDivElement {
  const dot = document.createElement('div')
  dot.setAttribute('aria-hidden', 'true')
  dot.style.cssText =
    'width:14px;height:14px;border-radius:9999px;background:var(--ap-red,#c9272c);border:2px solid #fff;box-sizing:border-box;box-shadow:0 0 0 6px rgba(201,39,44,0.2);'
  return dot
}

export interface Cluster {
  members: MapBranch[]
  x: number
  y: number
}

/** Agrupación voraz en pantalla: cada sede se une al primer grupo a menos de CLUSTER_RADIUS_PX. */
export function clusterInScreen(map: MapInstance, branches: MapBranch[]): Cluster[] {
  const clusters: Cluster[] = []
  for (const branch of branches) {
    const { x, y } = map.project([branch.point.lng, branch.point.lat])
    const near = clusters.find((cluster) => Math.hypot(cluster.x - x, cluster.y - y) <= CLUSTER_RADIUS_PX)
    if (near) {
      const n = near.members.length
      near.x = (near.x * n + x) / (n + 1)
      near.y = (near.y * n + y) / (n + 1)
      near.members.push(branch)
    } else {
      clusters.push({ members: [branch], x, y })
    }
  }
  return clusters
}
