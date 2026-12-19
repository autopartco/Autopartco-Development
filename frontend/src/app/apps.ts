import type { RouteObject } from 'react-router'

type AppName = 'admin' | 'portal' | 'marketplace'

/** Módulo de rutas de cada app. Cada uno es un chunk aparte: solo se descarga al entrar en su app. */
const APPS: Record<AppName, () => Promise<{ routes: RouteObject[] }>> = {
  admin: () => import('@/apps/admin/routes'),
  portal: () => import('@/apps/portal/routes'),
  marketplace: () => import('@/apps/marketplace/routes'),
}

const inApp = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`)

function appOf(path: string): AppName {
  if (inApp(path, '/admin')) return 'admin'
  if (inApp(path, '/portal')) return 'portal'
  return 'marketplace'
}

const patched = new Set<AppName>()

/** Ruta raíz del router: las rutas de cada app se cuelgan de ella y heredan su página de error. */
export const APP_ROOT_ID = 'root'

/**
 * `patchRoutesOnNavigation` del router: React Router la llama cuando una ruta no coincide o solo coincide con una
 * dinámica o el comodín (`*`). Añade una vez las rutas de la app de esa URL; las demás llamadas no hacen nada.
 */
export async function patchAppRoutes({ path, patch }: { path: string; patch: (routeId: string | null, children: RouteObject[]) => void }): Promise<void> {
  const app = appOf(path)
  if (patched.has(app)) return
  const { routes } = await APPS[app]()
  // Otra navegación pudo terminar antes mientras se descargaba el chunk.
  if (patched.has(app)) return
  patched.add(app)
  patch(APP_ROOT_ID, routes)
}
