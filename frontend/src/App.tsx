import { useSyncExternalStore } from 'react'
import { RouterProvider } from 'react-router'
import { router } from '@/app/router'
import { PageFallback } from '@/app/shared/page-fallback'
import { startRum } from '@/lib/rum'

startRum(router)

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
