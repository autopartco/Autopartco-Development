import type { RouteObject } from 'react-router'

export type AppName = 'admin' | 'portal' | 'marketplace'
type AppLoaders = Record<AppName, () => Promise<{ routes: RouteObject[] }>>

/** Ruta raíz del router: las rutas de cada app se cuelgan de ella y heredan su página de error. */
export const APP_ROOT_ID = 'root'

/** Módulo de rutas de cada app. Cada uno es un chunk aparte: solo se descarga al entrar en su app. */
const APPS: AppLoaders = {
  admin: () => import('@/apps/admin/routes'),
  portal: () => import('@/apps/portal/routes'),
  marketplace: () => import('@/apps/marketplace/routes'),
}

const inApp = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`)

/** App de una URL. Sin distinguir mayúsculas, igual que React Router al comparar rutas (`/Portal/…` es el portal). */
export function appOf(path: string): AppName {
  const lower = path.toLowerCase()
  if (inApp(lower, '/admin')) return 'admin'
  if (inApp(lower, '/portal')) return 'portal'
  return 'marketplace'
}

interface PatchArgs {
  path: string
  signal: AbortSignal
  patch: (routeId: string | null, children: RouteObject[]) => void
}

/**
 * Crea la `patchRoutesOnNavigation` del router: React Router la llama cuando una URL no coincide o solo coincide con
 * una ruta dinámica o el comodín (`*`). Añade una vez las rutas de la app de esa URL.
 */
export function createAppPatcher(apps: AppLoaders) {
  const patched = new Set<AppName>()
  return async function patchAppRoutes({ path, signal, patch }: PatchArgs): Promise<void> {
    const app = appOf(path)
    if (patched.has(app)) return
    const { routes } = await apps[app]()
    // Navegación abortada mientras bajaba el chunk (doble clic, otro enlace): React Router ignora `patch`, así que la
    // app no se marca y la siguiente navegación la añade. Otra navegación pudo añadirla ya mientras tanto.
    if (signal.aborted || patched.has(app)) return
    patch(APP_ROOT_ID, routes)
    patched.add(app)
  }
}

export const patchAppRoutes = createAppPatcher(APPS)
