import { Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { Outlet, ScrollRestoration, useLocation } from 'react-router'
import { SiteFooter } from './site-footer'
import { SiteHeader } from './site-header'
import { PageFallback } from '@/app/shared/page-fallback'
import { Toaster } from '@/components/ui/sonner'
import { usePageviews } from '@/lib/pageview'
import { markEntryLeft } from '@/lib/reveal'
import { currentShell, retireShell, SHELL_SAFETY_MS } from '@/shell/handoff'
import { APP_FRAME_CLASS, MAIN_CLASS, SKIP_LINK_CLASS } from './layout-frame'

/** Mueve el foco al contenido al cambiar de ruta, para lectores de pantalla y teclado. */
function useFocusMainOnNavigate() {
  const { pathname } = useLocation()
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    document.getElementById('contenido')?.focus({ preventScroll: true })
  }, [pathname])
}

/** Recuerda las entradas del historial que se dejan atrás, para no repetir las animaciones de entrada al volver. */
function useRememberLeftEntries() {
  const { key } = useLocation()
  const previous = useRef(key)
  useEffect(() => {
    if (previous.current !== key) markEntryLeft(previous.current)
    previous.current = key
  }, [key])
}

/** Ruta que representa cada carcasa del build (`data-shell`). */
const SHELL_PATHS: Record<string, string> = { inicio: '/', categorias: '/categorias', servicios: '/servicios', tiendas: '/tiendas' }

/**
 * Retira la carcasa del build si la ruta no es la suya: otra URL tras navegar, o `/servicios?category=…`, cuyo título
 * la carcasa no refleja. Si la página no llega a traspasar, la red de seguridad la retira a los 10 s.
 */
function useRetireShellOffRoute() {
  const { pathname, search } = useLocation()
  useLayoutEffect(() => {
    const shell = currentShell()
    if (!shell) return
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
    const hasCategory = shell === 'servicios' && new URLSearchParams(search).has('category')
    if (SHELL_PATHS[shell] !== path || hasCategory) retireShell()
  }, [pathname, search])
  useEffect(() => {
    const timer = window.setTimeout(retireShell, SHELL_SAFETY_MS)
    return () => window.clearTimeout(timer)
  }, [])
}

export function RootLayout() {
  useRetireShellOffRoute()
  useFocusMainOnNavigate()
  useRememberLeftEntries()
  usePageviews()
  return (
    // `overflow-x-clip` es una red de seguridad contra el scroll horizontal; a diferencia
    // de `hidden`, no crea un contenedor de scroll y no rompe la cabecera fija (sticky).
    <div className={APP_FRAME_CLASS}>
      <a
        href="#contenido"
        // Aparece sobre la cabecera carbón: fondo blanco para que se distinga.
        className={SKIP_LINK_CLASS}
      >
        Saltar al contenido
      </a>
      <SiteHeader />
      {/* Al menos una pantalla bajo la cabecera: el pie queda fuera de la primera pintura y no salta cuando el
          esqueleto o el código de la página dejan paso al contenido (CLS). */}
      <main id="contenido" tabIndex={-1} className={MAIN_CLASS}>
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </main>
      <SiteFooter />
      {/* Avisos del marketplace (compartir, carrito, reseñas). */}
      <Toaster position="bottom-center" closeButton />
      <ScrollRestoration />
    </div>
  )
}
