import type { RouteObject } from 'react-router'

type AppName = 'admin'

/** Módulo de rutas de cada app. Cada uno es un chunk aparte: solo se descarga al entrar en su app. */
const APPS: Record<AppName, () => Promise<{ routes: RouteObject[] }>> = {
  admin: () => import('@/apps/admin/routes'),
}

function appOf(path: string): AppName | undefined {
  return path === '/admin' || path.startsWith('/admin/') ? 'admin' : undefined
}

const patched = new Set<AppName>()

/**
 * `patchRoutesOnNavigation` del router: React Router la llama cuando una ruta no coincide o solo coincide con una
 * dinámica o el comodín (`*`). Añade una vez las rutas de la app de esa URL; las demás llamadas no hacen nada.
 */
export async function patchAppRoutes({ path, patch }: { path: string; patch: (routeId: string | null, children: RouteObject[]) => void }): Promise<void> {
  const app = appOf(path)
  if (!app || patched.has(app)) return
  const { routes } = await APPS[app]()
  // Otra navegación pudo terminar antes mientras se descargaba el chunk.
  if (patched.has(app)) return
  patched.add(app)
  patch(null, routes)
}
