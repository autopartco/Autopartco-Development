import { DATA_SOURCE } from '@/lib/api'
import { preloadAsync } from '@/lib/use-async'
import { getSession } from '@/features/auth/session-store'
import { getBranchService } from '../api/branch-service'
import { getDashboardService } from '../api/dashboard-service'
import { getOrderService } from '../api/order-service'
import { getPortalService } from '../api/portal-service'
import { getSubscriptionService } from '../api/subscription-service'
import { hasStoredBranchPreference } from './active-branch'

/**
 * Precarga del portal (§22.5): el código de cada pantalla y sus datos principales, para no encadenar
 * «descargar código → pedir datos» al entrar o al pasar el cursor por el menú. Solo adelanta lecturas que la
 * pantalla haría de todos modos; el servidor sigue autorizando cada una.
 */

/** Código de cada sección (mismos módulos que `apps/portal/pages.ts`: el navegador los descarga una sola vez). */
const SECTION_CHUNKS: Record<string, () => Promise<unknown>> = {
  inicio: () => import('../pages/portal-overview-page'),
  pedidos: () => import('../pages/orders-page'),
  'pedidos/*': () => import('../pages/order-detail-page'),
  citas: () => import('../pages/bookings-page'),
  productos: () => import('../pages/products-page'),
  'productos/*': () => import('../pages/product-form-page'),
  servicios: () => import('../pages/services-page'),
  inventario: () => import('../pages/inventory-page'),
  resenas: () => import('../pages/reviews-page'),
  preguntas: () => import('../pages/questions-page'),
  ventas: () => import('../pages/sales-page'),
  inteligencia: () => import('../pages/intelligence-reports-page'),
  promociones: () => import('../pages/promotions-page'),
  publicidad: () => import('../pages/ads/campaigns-page'),
  alertas: () => import('../pages/alerts-page'),
  tienda: () => import('../pages/store-profile-page'),
  sucursales: () => import('../pages/branches-page'),
  equipo: () => import('../pages/team-page'),
  configuracion: () => import('../pages/store-settings-page'),
  plan: () => import('../pages/portal-plan-page'),
}

const requested = new Set<string>()

/** Descarga el código de una sección (`pedidos`, `pedidos/*`…) sin montarla. Repetirlo no cuesta nada. */
export function preloadPortalSection(section: string): void {
  const load = SECTION_CHUNKS[section]
  if (!load || requested.has(section)) return
  requested.add(section)
  load().catch(() => requested.delete(section))
}

/**
 * Consultas principales por sección, con la misma clave y la misma llamada que su pantalla
 * (`useStoreQuery('orders:…')` en `orders-page.tsx`, `useStoreQuery('dashboard:…')` en `portal-overview-page.tsx`).
 * Si cambian allí, hay que cambiarlas aquí.
 */
const SECTION_QUERIES: Record<string, (storeId: string, branchId: string | undefined) => { key: string; fetch: () => Promise<unknown> }> = {
  pedidos: (storeId, branchId) => ({
    key: `portal:${storeId}:orders:${branchId ?? 'all'}`,
    fetch: async () => (await getOrderService()).list(storeId, { branchId }),
  }),
  inicio: (storeId, branchId) => ({
    key: `portal:${storeId}:dashboard:${branchId ?? 'all'}`,
    fetch: async () => (await getDashboardService()).dashboard(storeId, branchId),
  }),
}

/** Al pasar el cursor o enfocar un ítem del menú: código y datos principales de la sección. */
export function preloadPortalSectionIntent(storeId: string, section: string, branchId: string | undefined): void {
  preloadPortalSection(section)
  const query = SECTION_QUERIES[section]?.(storeId, branchId)
  if (query) preloadAsync(query.key, query.fetch)
}

/** `/portal/:storeId/pedidos/123` → `{ storeId, section: 'pedidos/*' }`. */
function parsePortalPath(pathname: string): { storeId: string; section: string } | undefined {
  const [root, rawStore, section = 'inicio', detail] = pathname.split('/').filter(Boolean)
  if (root !== 'portal' || !rawStore || ['pago', 'publicidad', 'solicitud'].includes(rawStore)) return undefined
  let storeId: string
  try {
    storeId = decodeURIComponent(rawStore)
  } catch {
    return undefined
  }
  return { storeId, section: detail && SECTION_CHUNKS[`${section}/*`] ? `${section}/*` : section }
}

const ignore = (promise: Promise<unknown>) => {
  promise.catch(() => undefined)
}

/**
 * Pide en paralelo lo que la carcasa y la pantalla de entrada van a necesitar. Las respuestas quedan como GET
 * compartidos recientes (`lib/api.ts`) y las recogen los componentes al montarse, sin repetir la petición.
 */
async function warmPortalData(storeId: string, section: string): Promise<void> {
  const [portal, subscriptions, branches] = await Promise.all([getPortalService(), getSubscriptionService(), getBranchService()])
  ignore(portal.myStores())
  ignore(portal.permissions(storeId))
  ignore(subscriptions.subscription(storeId))
  // Tipo de negocio que usa el menú para elegir sus grupos (`usePortalBusinessType`).
  ignore(portal.profile(storeId))
  // Sin `BRANCH_READ` el servidor responde 403 y nadie usa la respuesta; con él se ahorra un viaje tras los permisos.
  ignore(branches.list(storeId))
  // La sucursal activa sale de una preferencia por persona: si hay alguna guardada no se adivina.
  const query = hasStoredBranchPreference(storeId) ? undefined : SECTION_QUERIES[section]?.(storeId, undefined)
  if (query) ignore(query.fetch())
}

/**
 * Al montar `/portal/*`: descarga ya la carcasa y la pantalla de la URL, y en cuanto hay access token (antes de que
 * llegue el perfil) pide los datos de la carcasa y de la pantalla en paralelo.
 */
export function prefetchPortalLanding(pathname: string): void {
  const target = parsePortalPath(pathname)
  if (!target) return
  ignore(import('../components/portal-layout'))
  preloadPortalSection(target.section)
  if (DATA_SOURCE !== 'http') return
  if (getSession()) {
    ignore(warmPortalData(target.storeId, target.section))
    return
  }
  ignore(
    import('@/features/auth/api/http/http-auth-service').then(({ onAccessTokenRestored }) => {
      const stop = onAccessTokenRestored(() => {
        stop()
        ignore(warmPortalData(target.storeId, target.section))
      })
    }),
  )
}
