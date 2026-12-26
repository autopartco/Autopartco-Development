import { CogIcon, StoreIcon, WrenchIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Clases del marco del marketplace (contenedor, cabecera y `<main>`), compartidas por `RootLayout`, `SiteHeader` y la
 * carcasa estática del build (`src/shell/views.tsx`). Si la carcasa y la app dejan de medir igual, Chrome registra un
 * segundo LCP (ADR 0014): cualquier cambio de alto o de rejilla va aquí, no en cada sitio.
 */
export const APP_FRAME_CLASS = 'flex min-h-svh flex-col overflow-x-clip'

/** Al menos una pantalla bajo la cabecera: el pie queda fuera de la primera pintura (CLS). */
export const MAIN_CLASS = 'min-h-[calc(100svh-var(--header-h))] flex-1 outline-none'

export const SKIP_LINK_CLASS =
  'sr-only z-50 rounded-md bg-ap-white px-4 py-2.5 font-semibold text-ap-ink shadow-overlay focus:not-sr-only focus:fixed focus:top-3 focus:left-3'

export const HEADER_CLASS = 'ap-surface-dark sticky top-0 z-40 bg-ap-graphite'

export const HEADER_GRID_CLASS =
  "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 [grid-template-areas:'logo_actions'_'search_search'] xl:h-16 xl:grid-cols-[auto_minmax(12rem,1fr)_auto_auto] xl:gap-x-4 xl:[grid-template-areas:'logo_search_nav_actions']"

export const HEADER_LOGO_CLASS = 'flex h-14 items-center [grid-area:logo] xl:h-auto'

/** Fila del buscador. `hideSearch`: en el inicio, mientras el buscador del hero está a la vista. */
export function headerSearchCellClass(hideSearch: boolean) {
  return cn('flex min-w-0 items-center gap-1 pb-3 [grid-area:search] xl:min-w-48 xl:max-w-2xl xl:pb-0', hideSearch && 'md:max-xl:hidden')
}

export function headerSearchBoxClass(hideSearch: boolean) {
  return cn('min-w-0 flex-1', hideSearch && 'hidden xl:invisible xl:block')
}

export const HEADER_NAV_CLASS = 'hidden min-w-0 items-center gap-0 [grid-area:nav] xl:flex'

export const HEADER_ACTIONS_CLASS = 'flex min-w-0 items-center justify-end gap-0.5 *:shrink-0 [grid-area:actions]'

/** `also`: rutas hijas que cuentan como la misma sección (categoría y producto pertenecen a Repuestos; el servicio, a Servicios). */
export const NAV = [
  { to: '/categorias', label: 'Repuestos', icon: CogIcon, also: ['/categoria/', '/producto/'] },
  { to: '/servicios', label: 'Servicios', icon: WrenchIcon, also: ['/servicio/'] },
  { to: '/tiendas', label: 'Tiendas', icon: StoreIcon, also: [] as string[] },
]

export function isSectionActive(item: (typeof NAV)[number], pathname: string, isActive: boolean): boolean {
  return isActive || item.also.some((prefix) => pathname.startsWith(prefix))
}

/**
 * Enlace de la cabecera grafito (§3.5): la página activa se marca con una línea roja
 * (`ap-red-on-dark`, 4.6:1 sobre grafito) y texto blanco; el resto en gris claro.
 */
export function navClass({ isActive }: { isActive: boolean }) {
  return cn(
    'relative inline-flex h-11 shrink-0 items-center whitespace-nowrap rounded-md px-2.5 text-sm font-medium transition-colors duration-150 lg:h-10',
    'hover:bg-sidebar-accent hover:text-ap-white',
    'after:absolute after:inset-x-2.5 after:-bottom-0.5 after:h-0.5 after:bg-ap-red-on-dark after:opacity-0 after:transition-opacity after:duration-150',
    isActive ? 'text-ap-white after:opacity-100' : 'text-ap-on-dark-muted',
  )
}
