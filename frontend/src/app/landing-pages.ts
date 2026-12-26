/**
 * Páginas públicas del marketplace por las que se suele entrar (buscadores, enlaces compartidos). Sus importaciones
 * son dinámicas: la entrada solo guarda la ruta del chunk, no el código.
 *
 * `apps/marketplace/pages.ts` las usa con `lazy`, y `preloadLandingPage` las pide al arrancar, a la vez que el módulo de
 * rutas del marketplace. Sin esto, el código de la página no se pedía hasta que el router y la cabecera estaban
 * montados, y el contenido (el LCP) llegaba una cadena de descargas más tarde.
 */
export const LANDING_PAGES = {
  home: () => import('@/features/marketplace/pages/home-page'),
  search: () => import('@/features/marketplace/pages/search-page'),
  categories: () => import('@/features/marketplace/pages/categories-page'),
  category: () => import('@/features/marketplace/pages/category-page'),
  product: () => import('@/features/marketplace/pages/product-page'),
  stores: () => import('@/features/marketplace/pages/stores-page'),
  store: () => import('@/features/marketplace/pages/store-page'),
  services: () => import('@/features/services/pages/services-page'),
  service: () => import('@/features/services/pages/service-page'),
  cart: () => import('@/features/cart/pages/cart-page'),
}

export type LandingPage = keyof typeof LANDING_PAGES

/** Mismas rutas que `apps/marketplace/routes.tsx`, sin distinguir mayúsculas ni la barra final, como React Router. */
const PATTERNS: [RegExp, LandingPage][] = [
  [/^\/?$/, 'home'],
  [/^\/buscar\/?$/i, 'search'],
  [/^\/categorias\/?$/i, 'categories'],
  [/^\/categoria\/[^/]+\/?$/i, 'category'],
  [/^\/producto\/[^/]+\/?$/i, 'product'],
  [/^\/tiendas\/?$/i, 'stores'],
  [/^\/tiendas\/[^/]+\/?$/i, 'store'],
  [/^\/servicios\/?$/i, 'services'],
  [/^\/servicio\/[^/]+\/?$/i, 'service'],
  [/^\/carrito\/?$/i, 'cart'],
]

/** Página pública de una URL, o `null` si no es una de las de `LANDING_PAGES`. */
export function landingPageOf(path: string): LandingPage | null {
  return PATTERNS.find(([pattern]) => pattern.test(path))?.[1] ?? null
}

/** Empieza a descargar el código de la página de entrada. Un fallo se ignora: `lazy` lo reintenta y lo muestra. */
export function preloadLandingPage(path: string): void {
  const page = landingPageOf(path)
  if (page) LANDING_PAGES[page]().catch(() => {})
}
