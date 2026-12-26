import { useSyncExternalStore } from 'react'
import { RouterProvider } from 'react-router'
import { preloadLandingPage } from '@/app/landing-pages'
import { router } from '@/app/router'
import { PageFallback } from '@/app/shared/page-fallback'
import { startRum } from '@/lib/rum'

startRum(router)
// El código de la página de entrada se pide ya, en paralelo con las rutas de su app (ver `app/landing-pages.ts`).
preloadLandingPage(window.location.pathname)

const subscribe = (listener: () => void) => router.subscribe(listener)
const isReady = () => router.state.initialized

export default function App() {
  // Al arrancar no hay ninguna ruta hasta que baja la app de la URL (`app/apps.ts`): mientras tanto, el esqueleto de
  // carga en lugar de una página en blanco.
  const ready = useSyncExternalStore(subscribe, isReady, isReady)
  return (
    <>
      {!ready && <PageFallback />}
      <RouterProvider router={router} />
    </>
  )
}
