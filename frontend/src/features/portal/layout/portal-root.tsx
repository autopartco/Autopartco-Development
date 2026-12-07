import { Suspense, useEffect } from 'react'
import { Outlet, ScrollRestoration } from 'react-router'
import { Toaster } from '@/components/ui/sonner'
import { RequireSession } from '@/features/auth/components/require-session'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { prefetchPortalLanding } from '../lib/preload'

function PortalLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-16">
      <ListSkeleton rows={3} label="Cargando el portal" />
    </div>
  )
}

/**
 * Raíz de `/portal/*`: exige sesión (si falta, lleva a `/ingresar` conservando el destino) y
 * monta los avisos emergentes. No incluye la cabecera ni el pie del marketplace.
 */
export function PortalRoot() {
  // Mientras se recupera la sesión, ya se descargan la carcasa y la pantalla de la URL, y sus datos salen en paralelo
  // al perfil (§22.5).
  useEffect(() => prefetchPortalLanding(window.location.pathname), [])
  return (
    <>
      <RequireSession fallback={<PortalLoading />}>
        <Suspense fallback={<PortalLoading />}>
          <Outlet />
        </Suspense>
      </RequireSession>
      <Toaster position="bottom-right" closeButton />
      <ScrollRestoration />
    </>
  )
}
